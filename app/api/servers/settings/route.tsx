import { NextResponse } from "next/server";
import { readServers, writeServers, type Server } from "../route";
import { getCurrentProfile } from "@/lib/supabase";
import { removeUploadIfUnused } from "@/lib/uploadCleanup";

export interface RolePermissions {
  manageServer: boolean;
  manageChannels: boolean;
  manageRoles: boolean;
  deleteMessages: boolean;
  sendMessages: boolean;
  createInvite: boolean;
}

export interface ServerRole {
  id: string;
  name: string;
  color: string;
  permissions: RolePermissions;
}

export interface ServerChannel {
  id: string;
  name: string;
  type?: "text" | "voice";
  allowedRoleIds?: string[]; // Kosong = semua bisa lihat; diisi = khusus role tertentu
}

export interface ExtendedServer
  extends Omit<Server, "channels" | "ownerId" | "members"> {
  ownerId?: string;
  members?: string[];
  iconUrl?: string;
  iconColor?: string;
  bannerUrl?: string;
  bannerColor?: string;
  channels: ServerChannel[];
  roles?: ServerRole[];
  memberRoles?: Record<string, string[]>; // { [userId]: [roleId1, roleId2] }
}

const DEFAULT_PERMISSIONS: RolePermissions = {
  manageServer: false,
  manageChannels: false,
  manageRoles: false,
  deleteMessages: false,
  sendMessages: true,
  createInvite: true,
};

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 3);
}

function formatChannelSlug(raw: string) {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-_]/g, "");
}

// UPDATE SERVER SETTINGS, CHANNELS (PUBLIC/PRIVATE), & ROLES
export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const {
      serverId,
      userId,
      name,
      iconColor,
      iconUrl,
      bannerColor,
      bannerUrl,
      regenerateInvite,
      // Aksi Channel
      addChannel,
      addChannelName,
      updateChannel,
      renameChannel,
      deleteChannelId,
      // Aksi Role
      addRole,
      updateRole,
      deleteRoleId,
      toggleMemberRole,
    } = body;

    if (!serverId || !userId) {
      return NextResponse.json(
        { message: "Server ID dan User ID wajib diisi." },
        { status: 400 }
      );
    }
    const profile = await getCurrentProfile();
    if (!profile) {
      return NextResponse.json({ message: "Silakan masuk terlebih dahulu." }, { status: 401 });
    }
    if (userId !== profile.id) {
      return NextResponse.json({ message: "Tidak memiliki izin." }, { status: 403 });
    }

    const servers = (await readServers()) as ExtendedServer[];

    const idx = servers.findIndex((s) => s.id === serverId);
    if (idx === -1) {
      return NextResponse.json(
        { message: "Server tidak ditemukan." },
        { status: 404 }
      );
    }

    const existing = servers[idx];
    const isOwner = !existing.ownerId || existing.ownerId === userId;

    // Ambil permission role milik user saat ini
    const userRoleIds = existing.memberRoles?.[userId] ?? [];
    const userRoles = (existing.roles ?? []).filter((r) =>
      userRoleIds.includes(r.id)
    );
    const userPermissions: RolePermissions = {
      manageServer: userRoles.some((role) => role.permissions.manageServer),
      manageChannels: userRoles.some((role) => role.permissions.manageChannels),
      manageRoles: userRoles.some((role) => role.permissions.manageRoles),
      deleteMessages: userRoles.some((role) => role.permissions.deleteMessages),
      sendMessages: userRoles.some((role) => role.permissions.sendMessages),
      createInvite: userRoles.some((role) => role.permissions.createInvite),
    };
    const canManageChannels =
      isOwner || userRoles.some((r) => r.permissions.manageChannels);
    const canManageRoles =
      isOwner || userRoles.some((role) => role.permissions.manageRoles);
    const canManageServer =
      isOwner || userRoles.some((role) => role.permissions.manageServer);
    const hasChannelAction = Boolean(
      addChannel || addChannelName || updateChannel || renameChannel || deleteChannelId
    );
    const hasRoleAction = Boolean(
      addRole || updateRole || deleteRoleId || toggleMemberRole
    );
    const hasServerAction = Boolean(
      name ||
        iconColor ||
        iconUrl !== undefined ||
        bannerColor ||
        bannerUrl !== undefined ||
        regenerateInvite
    );

    if (hasChannelAction && !canManageChannels) {
      return NextResponse.json(
        { message: "Kamu tidak memiliki izin untuk mengelola channel." },
        { status: 403 }
      );
    }
    if (hasRoleAction && !canManageRoles) {
      return NextResponse.json(
        { message: "Kamu tidak memiliki izin untuk mengelola role." },
        { status: 403 }
      );
    }
    if (hasServerAction && !canManageServer) {
      return NextResponse.json(
        { message: "Kamu tidak memiliki izin untuk mengelola server." },
        { status: 403 }
      );
    }

    const canGrantPermissions = (permissions: Partial<RolePermissions>) =>
      isOwner ||
      Object.entries(permissions).every(
        ([key, enabled]) =>
          enabled !== true || userPermissions[key as keyof RolePermissions]
      );

    const nextName = name?.trim() || existing.name;
    const nextIconUrl = iconUrl !== undefined ? iconUrl : existing.iconUrl ?? "";
    const nextBannerUrl =
      bannerUrl !== undefined ? bannerUrl : existing.bannerUrl ?? "";
    const oldMedia = [existing.iconUrl, existing.bannerUrl].filter(
      (url): url is string => Boolean(url && url !== nextIconUrl && url !== nextBannerUrl)
    );

    // --- KELOLA CHANNELS ---
    let nextChannels: ServerChannel[] = [...existing.channels];

    // 1. Tambah Text Channel baru (mendukung Public & Private Role)
    const rawNewChannelName = addChannel?.name ?? addChannelName;
    if (rawNewChannelName) {
      const slug = formatChannelSlug(rawNewChannelName);
      if (!slug) {
        return NextResponse.json(
          { message: "Nama channel tidak valid." },
          { status: 400 }
        );
      }
      if (nextChannels.some((c) => c.name === slug)) {
        return NextResponse.json(
          { message: `Channel #${slug} sudah ada.` },
          { status: 409 }
        );
      }
      const requestedRoleIds = Array.isArray(addChannel?.allowedRoleIds)
        ? addChannel.allowedRoleIds
        : [];
      if (
        requestedRoleIds.some(
          (roleId: string) => !existing.roles?.some((role) => role.id === roleId)
        )
      ) {
        return NextResponse.json(
          { message: "Channel mengandung role yang tidak valid." },
          { status: 400 }
        );
      }
      const channelType = addChannel?.type === "voice" ? "voice" : "text";
      nextChannels.push({
        id: `ch_${crypto.randomUUID()}`,
        name: slug,
        type: channelType,
        allowedRoleIds: requestedRoleIds,
      });
    }

    // 2. Update Channel (Rename &/atau ubah allowedRoleIds)
    if (updateChannel?.id) {
      if (
        updateChannel.allowedRoleIds !== undefined &&
        (!Array.isArray(updateChannel.allowedRoleIds) ||
          updateChannel.allowedRoleIds.some(
            (roleId: string) =>
              !existing.roles?.some((role) => role.id === roleId)
          ))
      ) {
        return NextResponse.json(
          { message: "Channel mengandung role yang tidak valid." },
          { status: 400 }
        );
      }
      nextChannels = nextChannels.map((c) => {
        if (c.id !== updateChannel.id) return c;
        const nextSlug = updateChannel.name
          ? formatChannelSlug(updateChannel.name) || c.name
          : c.name;
        return {
          ...c,
          name: nextSlug,
          allowedRoleIds:
            updateChannel.allowedRoleIds !== undefined
              ? updateChannel.allowedRoleIds
              : c.allowedRoleIds ?? [],
        };
      });
    } else if (renameChannel?.id && renameChannel?.name) {
      const slug = formatChannelSlug(renameChannel.name);
      if (!slug) {
        return NextResponse.json(
          { message: "Nama channel tidak valid." },
          { status: 400 }
        );
      }
      nextChannels = nextChannels.map((c) =>
        c.id === renameChannel.id ? { ...c, name: slug } : c
      );
    }

    // 3. Hapus Text Channel (minimal sisakan 1)
    if (deleteChannelId) {
      if (nextChannels.length <= 1) {
        return NextResponse.json(
          { message: "Server minimal harus memiliki 1 text channel." },
          { status: 400 }
        );
      }
      nextChannels = nextChannels.filter((c) => c.id !== deleteChannelId);
    }

    // --- KELOLA ROLES & PERMISSIONS ---
    let nextRoles: ServerRole[] = [...(existing.roles ?? [])];
    const nextMemberRoles: Record<string, string[]> = {
      ...(existing.memberRoles ?? {}),
    };

    if (addRole?.name) {
      const roleName = addRole.name.trim();
      if (!roleName) {
        return NextResponse.json(
          { message: "Nama role tidak boleh kosong." },
          { status: 400 }
        );
      }
      if (!canGrantPermissions(addRole.permissions ?? {})) {
        return NextResponse.json(
          { message: "Role tidak boleh mendapat izin yang tidak kamu miliki." },
          { status: 403 }
        );
      }
      const permissions = {
        ...DEFAULT_PERMISSIONS,
        ...(addRole.permissions ?? {}),
      };
      if (!isOwner) {
        for (const key of Object.keys(DEFAULT_PERMISSIONS) as Array<
          keyof RolePermissions
        >) {
          if (!userPermissions[key]) permissions[key] = false;
        }
      }
      nextRoles.push({
        id: `role_${crypto.randomUUID()}`,
        name: roleName,
        color: addRole.color || "bg-indigo-500",
        permissions,
      });
    }

    if (updateRole?.id) {
      const roleBeingUpdated = nextRoles.find(
        (role) => role.id === updateRole.id
      );
      if (!roleBeingUpdated) {
        return NextResponse.json({ message: "Role tidak ditemukan." }, { status: 404 });
      }
      if (
        !isOwner &&
        Object.entries(roleBeingUpdated.permissions).some(
          ([key, enabled]) =>
            enabled &&
            !userPermissions[key as keyof RolePermissions]
        )
      ) {
        return NextResponse.json(
          { message: "Kamu tidak dapat mengubah role dengan izin lebih tinggi." },
          { status: 403 }
        );
      }
      if (
        updateRole.permissions &&
        !canGrantPermissions(updateRole.permissions)
      ) {
        return NextResponse.json(
          { message: "Role tidak boleh mendapat izin yang tidak kamu miliki." },
          { status: 403 }
        );
      }
      nextRoles = nextRoles.map((r) =>
        r.id === updateRole.id
          ? {
              ...r,
              name: updateRole.name?.trim() || r.name,
              color: updateRole.color || r.color,
              permissions: updateRole.permissions
                ? { ...r.permissions, ...updateRole.permissions }
                : r.permissions,
            }
          : r
      );
    }

    if (deleteRoleId) {
      const roleBeingDeleted = nextRoles.find(
        (role) => role.id === deleteRoleId
      );
      if (!roleBeingDeleted) {
        return NextResponse.json({ message: "Role tidak ditemukan." }, { status: 404 });
      }
      if (
        !isOwner &&
        Object.entries(roleBeingDeleted.permissions).some(
          ([key, enabled]) =>
            enabled &&
            !userPermissions[key as keyof RolePermissions]
        )
      ) {
        return NextResponse.json(
          { message: "Kamu tidak dapat menghapus role dengan izin lebih tinggi." },
          { status: 403 }
        );
      }
      nextRoles = nextRoles.filter((r) => r.id !== deleteRoleId);
      // Bersihkan role yang dihapus dari member dan daftar private channel
      for (const mId of Object.keys(nextMemberRoles)) {
        nextMemberRoles[mId] = (nextMemberRoles[mId] ?? []).filter(
          (id) => id !== deleteRoleId
        );
      }
      nextChannels = nextChannels.map((ch) =>
        ch.allowedRoleIds
          ? {
              ...ch,
              allowedRoleIds: ch.allowedRoleIds.filter(
                (id) => id !== deleteRoleId
              ),
            }
          : ch
      );
    }

    if (toggleMemberRole?.targetUserId && toggleMemberRole?.roleId) {
      const { targetUserId, roleId } = toggleMemberRole;
      if (
        targetUserId === existing.ownerId ||
        (!existing.members?.includes("*") &&
          !existing.members?.includes(targetUserId)) ||
        !nextRoles.some((role) => role.id === roleId)
      ) {
        return NextResponse.json(
          { message: "Anggota atau role tidak valid." },
          { status: 400 }
        );
      }
      const targetRole = nextRoles.find((role) => role.id === roleId)!;
      const currentList = nextMemberRoles[targetUserId] ?? [];
      if (
        !currentList.includes(roleId) &&
        !canGrantPermissions(targetRole.permissions)
      ) {
        return NextResponse.json(
          { message: "Kamu tidak dapat memberikan role dengan izin lebih tinggi." },
          { status: 403 }
        );
      }
      nextMemberRoles[targetUserId] = currentList.includes(roleId)
        ? currentList.filter((id) => id !== roleId)
        : [...currentList, roleId];
    }

    const nextInviteCode = regenerateInvite
      ? Math.random().toString(36).substring(2, 8).toUpperCase()
      : existing.inviteCode;

    const updatedServer: ExtendedServer = {
      ...existing,
      ownerId: existing.ownerId || userId,
      name: nextName,
      initials: getInitials(nextName),
      iconColor: iconColor || existing.iconColor || "bg-indigo-600",
      iconUrl: nextIconUrl,
      bannerColor: bannerColor || existing.bannerColor || "bg-zinc-800",
      bannerUrl: nextBannerUrl,
      inviteCode: nextInviteCode,
      channels: nextChannels,
      roles: nextRoles,
      memberRoles: nextMemberRoles,
    };

    servers[idx] = updatedServer;
    await writeServers(servers);
    for (const url of oldMedia) {
      await removeUploadIfUnused(url);
    }

    return NextResponse.json({ server: updatedServer }, { status: 200 });
  } catch (error) {
    console.error("Update server error:", error);
    return NextResponse.json(
      { message: "Gagal memperbarui server." },
      { status: 500 }
    );
  }
}

// DELETE SERVER (OWNER ONLY)
export async function DELETE(request: Request) {
  try {
    const { serverId, userId } = await request.json();
    const profile = await getCurrentProfile();
    if (!profile) {
      return NextResponse.json({ message: "Silakan masuk terlebih dahulu." }, { status: 401 });
    }
    if (userId !== profile.id) {
      return NextResponse.json({ message: "Tidak memiliki izin." }, { status: 403 });
    }

    const servers = (await readServers()) as ExtendedServer[];

    const target = servers.find((s) => s.id === serverId);
    if (!target) {
      return NextResponse.json(
        { message: "Server tidak ditemukan." },
        { status: 404 }
      );
    }

    if (target.ownerId && target.ownerId !== userId) {
      return NextResponse.json(
        { message: "Hanya pembuat server yang bisa menghapus server ini." },
        { status: 403 }
      );
    }

    const remaining = servers.filter((s) => s.id !== serverId);
    await writeServers(remaining);
    for (const url of [target.iconUrl, target.bannerUrl]) {
      if (url) await removeUploadIfUnused(url);
    }

    return NextResponse.json({ deletedId: serverId }, { status: 200 });
  } catch (error) {
    console.error("Delete server error:", error);
    return NextResponse.json(
      { message: "Gagal menghapus server." },
      { status: 500 }
    );
  }
}