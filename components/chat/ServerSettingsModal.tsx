"use client";

import { useRef, useState } from "react";
import {
  AddSquareLinear,
  CheckLinear,
  CloseLinear,
} from "@icons-d2/react";
import type {
  ExtendedServer,
  RolePermissions,
  ServerRole,
} from "@/app/api/servers/settings/route";
import type { SafeUser } from "./types";

interface ServerSettingsModalProps {
  open: boolean;
  server: ExtendedServer | null;
  userId: string;
  members?: SafeUser[];
  onClose: () => void;
  onUpdated: (updatedServer: ExtendedServer) => void;
  onDeleted: (deletedServerId: string) => void;
}

const COLOR_OPTIONS = [
  { label: "Indigo", value: "bg-indigo-600" },
  { label: "Emerald", value: "bg-emerald-600" },
  { label: "Rose", value: "bg-rose-600" },
  { label: "Amber", value: "bg-amber-600" },
  { label: "Sky", value: "bg-sky-600" },
  { label: "Zinc", value: "bg-zinc-800" },
];

const PERMISSION_LIST: {
  key: keyof RolePermissions;
  label: string;
  desc: string;
}[] = [
  {
    key: "manageServer",
    label: "Kelola Server",
    desc: "Ubah nama, icon, dan banner server",
  },
  {
    key: "manageChannels",
    label: "Kelola Text Channels",
    desc: "Tambah, ubah nama, dan hapus channel",
  },
  {
    key: "manageRoles",
    label: "Kelola Roles",
    desc: "Buat dan atur role anggota",
  },
  {
    key: "deleteMessages",
    label: "Hapus Pesan Anggota",
    desc: "Moderasi dan hapus pesan user lain",
  },
  {
    key: "sendMessages",
    label: "Kirim Pesan",
    desc: "Mengirim pesan di text channel",
  },
  {
    key: "createInvite",
    label: "Bagikan Kode Invite",
    desc: "Melihat dan menyalin kode undangan",
  },
];

export default function ServerSettingsModal({
  open,
  server,
  userId,
  members = [],
  onClose,
  onUpdated,
  onDeleted,
}: ServerSettingsModalProps) {
  const [activeTab, setActiveTab] = useState<"overview" | "roles" | "members">(
    "overview"
  );

  // State Overview
  const [name, setName] = useState(server?.name ?? "");
  const [iconColor, setIconColor] = useState(
    server?.iconColor || "bg-indigo-600"
  );
  const [iconUrl, setIconUrl] = useState(server?.iconUrl || "");
  const [bannerColor, setBannerColor] = useState(
    server?.bannerColor || "bg-zinc-800"
  );
  const [bannerUrl, setBannerUrl] = useState(server?.bannerUrl || "");

  // State Roles
  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleColor, setNewRoleColor] = useState("bg-indigo-600");
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(
    server?.roles?.[0]?.id ?? null
  );

  // State Members UI
  const [memberSearch, setMemberSearch] = useState("");
  const [openRolePickerUserId, setOpenRolePickerUserId] = useState<
    string | null
  >(null);

  const [uploadingType, setUploadingType] = useState<"icon" | "banner" | null>(
    null
  );
  const [errorMsg, setErrorMsg] = useState("");
  const [loading, setLoading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const iconInputRef = useRef<HTMLInputElement | null>(null);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);

  if (!open || !server) return null;

  const isOwner = !server.ownerId || server.ownerId === userId;
  const userRoleIds = server.memberRoles?.[userId] ?? [];
  const userRoles = (server.roles ?? []).filter((r) =>
    userRoleIds.includes(r.id)
  );
  const canManageServer =
    isOwner || userRoles.some((r) => r.permissions.manageServer);
  const canManageRoles =
    isOwner || userRoles.some((r) => r.permissions.manageRoles);

  const activeView =
    activeTab === "overview" && !canManageServer
      ? canManageRoles
        ? "roles"
        : "members"
      : activeTab;

  if (!canManageServer && !canManageRoles) return null;

  const roles = server.roles ?? [];
  const selectedRole: ServerRole | null =
    roles.find((r) => r.id === selectedRoleId) ?? roles[0] ?? null;

  // Filter HANYA member yang terdaftar di server ini (server.members + ownerId)
  const serverMemberIds = new Set<string>([
    ...(server.members ?? []),
    ...(server.ownerId ? [server.ownerId] : []),
    userId,
  ]);
  const serverMembers = server.members?.includes("*")
    ? members
    : members.filter((m) => serverMemberIds.has(m.id));
  const filteredServerMembers = serverMembers.filter((m) => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q)
    );
  });

  const hasChanges =
    name.trim() !== server.name ||
    iconColor !== (server.iconColor || "bg-indigo-600") ||
    bannerColor !== (server.bannerColor || "bg-zinc-800");

  const patchServer = async (payload: Record<string, unknown>) => {
    setErrorMsg("");
    try {
      const res = await fetch("/api/servers/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serverId: server.id,
          userId,
          ...payload,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || "Gagal memperbarui server.");
        return null;
      }

      onUpdated(data.server);
      return data.server as ExtendedServer;
    } catch {
      setErrorMsg("Terjadi kesalahan jaringan.");
      return null;
    }
  };

  // --- HANDLER ROLES ---
  const handleCreateRole = async () => {
    if (!newRoleName.trim() || !canManageRoles) return;
    const updated = await patchServer({
      addRole: { name: newRoleName.trim(), color: newRoleColor },
    });
    if (updated) {
      setNewRoleName("");
      const created = updated.roles?.[updated.roles.length - 1];
      if (created) setSelectedRoleId(created.id);
    }
  };

  const handleTogglePermission = async (
    role: ServerRole,
    key: keyof RolePermissions
  ) => {
    if (!canManageRoles) return;
    await patchServer({
      updateRole: {
        id: role.id,
        permissions: {
          [key]: !role.permissions[key],
        },
      },
    });
  };

  const handleDeleteRole = async (roleId: string) => {
    if (!canManageRoles) return;
    const updated = await patchServer({ deleteRoleId: roleId });
    if (updated) {
      setSelectedRoleId(updated.roles?.[0]?.id ?? null);
    }
  };

  // --- HANDLER MEDIA ---
  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    type: "icon" | "banner"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingType(type);
    setErrorMsg("");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || "Gagal upload gambar.");
        return;
      }

      if (type === "icon") {
        setIconUrl(data.url);
        await patchServer({ iconUrl: data.url });
      } else {
        setBannerUrl(data.url);
        await patchServer({ bannerUrl: data.url });
      }
    } catch {
      setErrorMsg("Gagal mengunggah gambar.");
    } finally {
      setUploadingType(null);
      e.target.value = "";
    }
  };

  const handleRemoveImage = async (
    e: React.MouseEvent,
    type: "icon" | "banner"
  ) => {
    e.stopPropagation();
    if (type === "icon") {
      setIconUrl("");
      await patchServer({ iconUrl: "" });
    } else {
      setBannerUrl("");
      await patchServer({ bannerUrl: "" });
    }
  };

  const handleSubmitOverview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasChanges) {
      onClose();
      return;
    }

    setLoading(true);
    const updated = await patchServer({
      name: name.trim(),
      iconColor,
      bannerColor,
    });
    setLoading(false);

    if (updated) onClose();
  };

  const handleDeleteServer = async () => {
    if (!isOwner) return;
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/servers/settings", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ serverId: server.id, userId }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || "Gagal menghapus server.");
        return;
      }

      onDeleted(server.id);
      onClose();
    } catch {
      setErrorMsg("Terjadi kesalahan jaringan.");
    } finally {
      setLoading(false);
    }
  };

  const previewInitials = (name || server.name)
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 3);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-xs">
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
        {/* Header */}
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-white">Server Settings</h2>
            <p className="text-[11px] text-zinc-400">
              {isOwner ? "Pembuat Server" : "Kelola Server"} • {server.name}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Tutup pengaturan server"
            className="rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
          >
            <CloseLinear size={16} />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="mb-5 flex gap-1 rounded-xl border border-zinc-800 bg-zinc-950 p-1">
          {[
            ...(canManageServer
              ? [{ id: "overview", label: "Overview" }]
              : []),
            ...(canManageRoles
              ? [{ id: "roles", label: `Roles (${roles.length})` }]
              : []),
            { id: "members", label: `Members (${serverMembers.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id as "overview" | "roles" | "members");
                setOpenRolePickerUserId(null);
              }}
              className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition ${
                activeView === tab.id
                  ? "bg-zinc-800 text-white"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="mb-4 rounded-lg border border-red-900/60 bg-red-950/50 px-3.5 py-2.5 text-xs text-red-300">
            {errorMsg}
          </div>
        )}

        {/* ================= TAB 1: OVERVIEW ================= */}
        {activeView === "overview" && canManageServer && (
          <>
            <input
              ref={iconInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => handleImageUpload(e, "icon")}
              className="hidden"
            />
            <input
              ref={bannerInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => handleImageUpload(e, "banner")}
              className="hidden"
            />

            <div className="mb-5 overflow-hidden rounded-xl border border-zinc-800/80 bg-zinc-950">
              <div
                onClick={() => bannerInputRef.current?.click()}
                title="Klik untuk ganti banner server"
                className={`group relative h-24 w-full cursor-pointer ${bannerColor}`}
              >
                {bannerUrl && (
                  <img
                    src={bannerUrl}
                    alt="Server Banner"
                    className="h-full w-full object-cover"
                  />
                )}
                <div className="absolute inset-0 flex items-center justify-center bg-black/45 text-xs font-semibold text-white opacity-0 transition group-hover:opacity-100">
                  {uploadingType === "banner" ? "Uploading..." : "Ubah Banner"}
                </div>
                {bannerUrl && (
                  <button
                    type="button"
                    onClick={(e) => handleRemoveImage(e, "banner")}
                    aria-label="Hapus banner server"
                    className="absolute top-2 right-2 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-xs text-zinc-200 opacity-0 transition hover:bg-red-600 hover:text-white group-hover:opacity-100"
                  >
                    <CloseLinear size={14} />
                  </button>
                )}
              </div>

              <div className="px-4 pb-4">
                <div className="-mt-9 mb-2 flex items-end justify-between">
                  <div className="group relative">
                    <button
                      type="button"
                      onClick={() => iconInputRef.current?.click()}
                      className={`relative flex h-18 w-18 cursor-pointer items-center justify-center overflow-hidden rounded-2xl border-4 border-zinc-950 text-lg font-bold uppercase text-white ${iconColor}`}
                    >
                      {iconUrl ? (
                        <img
                          src={iconUrl}
                          alt={name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        previewInitials
                      )}
                      <span className="absolute inset-0 flex items-center justify-center bg-black/55 text-[10px] font-semibold opacity-0 transition group-hover:opacity-100">
                        {uploadingType === "icon" ? "..." : "Ganti"}
                      </span>
                    </button>

                    {iconUrl && (
                      <button
                        type="button"
                        onClick={(e) => handleRemoveImage(e, "icon")}
                        aria-label="Hapus ikon server"
                        className="absolute -top-1 -right-1 z-10 flex h-5 w-5 items-center justify-center rounded-full border border-zinc-950 bg-zinc-800 text-[10px] text-zinc-200 opacity-0 transition hover:bg-red-600 hover:text-white group-hover:opacity-100"
                      >
                        <CloseLinear size={12} />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1">
                    <span className="font-mono text-xs font-semibold text-zinc-200">
                      {server.inviteCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => patchServer({ regenerateInvite: true })}
                      className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-700 hover:text-white"
                    >
                      Reset
                    </button>
                  </div>
                </div>

                <p className="truncate font-semibold text-white">
                  {name || "Nama Server"}
                </p>
                <p className="text-xs text-zinc-400">
                  {serverMembers.length} Members • {roles.length} Roles
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmitOverview} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Warna Icon
                  </label>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {COLOR_OPTIONS.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        onClick={() => setIconColor(c.value)}
                        className={`h-6 w-6 rounded-full transition ${c.value} ${
                          iconColor === c.value
                            ? "ring-2 ring-white ring-offset-2 ring-offset-zinc-900"
                            : "opacity-75 hover:opacity-100"
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Warna Banner
                  </label>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {COLOR_OPTIONS.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        onClick={() => setBannerColor(c.value)}
                        className={`h-6 w-6 rounded-full transition ${c.value} ${
                          bannerColor === c.value
                            ? "ring-2 ring-white ring-offset-2 ring-offset-zinc-900"
                            : "opacity-75 hover:opacity-100"
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300">
                  Server Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-zinc-500 focus:outline-none"
                />
              </div>

              {isOwner && (
                <div className="border-t border-zinc-800 pt-3">
                  {!confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="text-xs font-medium text-red-400 hover:text-red-300"
                    >
                      Hapus Server Ini
                    </button>
                  ) : (
                    <div className="flex items-center justify-between rounded-lg border border-red-900/60 bg-red-950/30 px-3 py-2">
                      <span className="text-xs text-red-300">
                        Yakin hapus permanen?
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                          className="text-xs text-zinc-400 hover:text-white"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          onClick={handleDeleteServer}
                          disabled={loading}
                          className="rounded bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-500"
                        >
                          Ya, Hapus
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end pt-1">
                {hasChanges ? (
                  <button
                    type="submit"
                    disabled={loading || uploadingType !== null}
                    className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
                  >
                    {loading ? "Menyimpan..." : "Simpan Perubahan"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-lg bg-zinc-800 px-4 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-700 hover:text-white"
                  >
                    Close
                  </button>
                )}
              </div>
            </form>
          </>
        )}

        {/* ================= TAB 2: ROLES & PERMISSIONS ================= */}
        {activeView === "roles" && canManageRoles && (
          <div className="space-y-4">
            {canManageRoles && (
              <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3">
                <p className="mb-2 text-xs font-semibold text-zinc-300">
                  Buat Role Baru
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newRoleName}
                    onChange={(e) => setNewRoleName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleCreateRole();
                      }
                    }}
                    placeholder="Contoh: Moderator, VIP, Admin..."
                    className="flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 focus:border-zinc-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleCreateRole}
                    disabled={!newRoleName.trim()}
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-40"
                  >
                    <span className="flex items-center gap-1">
                      <AddSquareLinear size={14} />
                      Buat
                    </span>
                  </button>
                </div>
                <div className="mt-2.5 flex items-center gap-1.5">
                  <span className="mr-1 text-[11px] text-zinc-400">Warna:</span>
                  {COLOR_OPTIONS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => setNewRoleColor(c.value)}
                      className={`h-5 w-5 rounded-full ${c.value} ${
                        newRoleColor === c.value
                          ? "ring-2 ring-white ring-offset-2 ring-offset-zinc-950"
                          : "opacity-70 hover:opacity-100"
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}

            {roles.length === 0 ? (
              <p className="py-6 text-center text-xs text-zinc-500">
                Belum ada role di server ini.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {roles.map((role) => {
                    const active = selectedRole?.id === role.id;
                    return (
                      <button
                        key={role.id}
                        type="button"
                        onClick={() => setSelectedRoleId(role.id)}
                        className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                          active
                            ? "border-white/40 bg-zinc-800 text-white"
                            : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        <span className={`h-2.5 w-2.5 rounded-full ${role.color}`} />
                        {role.name}
                      </button>
                    );
                  })}
                </div>

                {selectedRole && (
                  <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950 p-3.5">
                    <div className="flex items-center justify-between border-b border-zinc-800 pb-2.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-3 w-3 rounded-full ${selectedRole.color}`}
                        />
                        <span className="text-sm font-semibold text-white">
                          Izin Role: {selectedRole.name}
                        </span>
                      </div>
                      {canManageRoles && (
                        <button
                          type="button"
                          onClick={() => handleDeleteRole(selectedRole.id)}
                          className="text-xs text-red-400 hover:text-red-300"
                        >
                          Hapus Role
                        </button>
                      )}
                    </div>

                    <div className="space-y-2">
                      {PERMISSION_LIST.map((perm) => {
                        const enabled = selectedRole.permissions[perm.key];
                        return (
                          <div
                            key={perm.key}
                            onClick={() =>
                              canManageRoles &&
                              handleTogglePermission(selectedRole, perm.key)
                            }
                            className={`flex items-center justify-between rounded-lg border border-zinc-800/70 bg-zinc-900/60 px-3 py-2 transition ${
                              canManageRoles
                                ? "cursor-pointer hover:bg-zinc-900"
                                : "opacity-75"
                            }`}
                          >
                            <div>
                              <p className="text-xs font-medium text-zinc-100">
                                {perm.label}
                              </p>
                              <p className="text-[11px] text-zinc-400">
                                {perm.desc}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={!canManageRoles}
                              className={`h-5 w-9 rounded-full p-0.5 transition ${
                                enabled ? "bg-emerald-600" : "bg-zinc-700"
                              }`}
                            >
                              <span
                                className={`block h-4 w-4 rounded-full bg-white transition-transform ${
                                  enabled ? "translate-x-4" : "translate-x-0"
                                }`}
                              />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-zinc-800 px-4 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-700 hover:text-white"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {/* ================= TAB 3: MEMBERS SERVER (COMPACT LIST + POPOVER) ================= */}
        {activeView === "members" && (
          <div className="space-y-3">
            <input
              type="text"
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
              placeholder={`Cari dari ${serverMembers.length} anggota server...`}
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:border-zinc-600 focus:outline-none"
            />

            {filteredServerMembers.length === 0 ? (
              <p className="py-6 text-center text-xs text-zinc-500">
                Tidak ada anggota yang cocok.
              </p>
            ) : (
              <div className="max-h-72 divide-y divide-zinc-800/80 overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-950">
                {filteredServerMembers.map((member) => {
                  const assignedIds = server.memberRoles?.[member.id] ?? [];
                  const assignedRoles = roles.filter((r) =>
                    assignedIds.includes(r.id)
                  );
                  const isPickerOpen = openRolePickerUserId === member.id;

                  return (
                    <div key={member.id} className="p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div
                            className={`flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full text-[11px] font-bold uppercase text-white ${
                              member.avatarColor || "bg-zinc-700"
                            }`}
                          >
                            {member.avatarUrl ? (
                              <img
                                src={member.avatarUrl}
                                alt={member.name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              member.name.slice(0, 2)
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="truncate text-xs font-semibold text-white">
                                {member.name}
                              </p>
                              {member.id === server.ownerId && (
                                <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.2 text-[9px] font-bold text-amber-400">
                                  OWNER
                                </span>
                              )}
                            </div>
                            <p className="truncate text-[10px] text-zinc-500">
                              {member.email}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                          {assignedRoles.map((r) => (
                            <span
                              key={r.id}
                              className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-200"
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${r.color}`}
                              />
                              {r.name}
                              {canManageRoles && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    patchServer({
                                      toggleMemberRole: {
                                        targetUserId: member.id,
                                        roleId: r.id,
                                      },
                                    })
                                  }
                                  title="Lepas role"
                                  className="ml-0.5 text-zinc-500 hover:text-red-400"
                                >
                                  <CloseLinear size={12} />
                                </button>
                              )}
                            </span>
                          ))}

                          {canManageRoles && roles.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setOpenRolePickerUserId(
                                  isPickerOpen ? null : member.id
                                )
                              }
                              title="Tambah / Atur Role"
                              className={`flex h-5 w-5 items-center justify-center rounded-md border text-xs font-bold transition ${
                                isPickerOpen
                                  ? "border-indigo-500 bg-indigo-600 text-white"
                                  : "border-zinc-700 bg-zinc-900 text-zinc-400 hover:border-zinc-500 hover:text-white"
                              }`}
                            >
                              <AddSquareLinear size={14} />
                            </button>
                          )}
                        </div>
                      </div>

                      {isPickerOpen && canManageRoles && roles.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 p-2">
                          {roles.map((r) => {
                            const hasRole = assignedIds.includes(r.id);
                            return (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() =>
                                  patchServer({
                                    toggleMemberRole: {
                                      targetUserId: member.id,
                                      roleId: r.id,
                                    },
                                  })
                                }
                                className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                                  hasRole
                                    ? "border-indigo-500/60 bg-indigo-950/60 text-white"
                                    : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                                }`}
                              >
                                <span
                                  className={`h-2 w-2 rounded-full ${r.color}`}
                                />
                                {r.name}
                                {hasRole && (
                                  <CheckLinear
                                    size={13}
                                    className="text-indigo-400"
                                  />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-zinc-800 px-4 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-700 hover:text-white"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}