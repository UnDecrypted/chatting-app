"use client";

import { useMemo, useState } from "react";
import {
  AddSquareLinear,
  ChatRoundLineLinear,
  CloseLinear,
  HashtagLinear,
  LockKeyholeLinear,
  SettingsLinear,
  VolumeLoudLinear,
} from "@icons-d2/react";
import type { ExtendedServer } from "@/app/api/servers/settings/route";
import type { PresenceStatus } from "@/lib/chatEvents";
import type { SafeUser } from "./types";

interface ChatSidebarProps {
  user: SafeUser;
  allUsers: SafeUser[];
  filteredUsers: SafeUser[];
  servers: ExtendedServer[];
  activeNav: "dm" | string;
  activeDmUserId: string | null;
  activeChannelId: string;
  searchQuery: string;
  mobileMenuOpen: boolean;
  copiedInvite: boolean;
  unreadCounts?: Record<string, number>;
  userStatuses: Record<string, PresenceStatus>;
  onSearchChange: (q: string) => void;
  onCloseMobileMenu: () => void;
  onSelectDm: () => void;
  onSelectServer: (server: ExtendedServer) => void;
  onSelectDmUser: (userId: string) => void;
  onSelectChannel: (channelId: string) => void;
  onOpenServerModal: () => void;
  onOpenChannelModal: () => void;
  onOpenProfileModal: () => void;
  onOpenServerSettings: () => void;
  onUpdateServer: (updatedServer: ExtendedServer) => void;
  onCopyInvite: () => void;
  onLogout: () => void;
}

function formatBadgeCount(count: number): string {
  return count > 99 ? "99+" : String(count);
}

export default function ChatSidebar({
  user,
  allUsers,
  filteredUsers,
  servers,
  activeNav,
  activeDmUserId,
  activeChannelId,
  searchQuery,
  mobileMenuOpen,
  copiedInvite,
  unreadCounts = {},
  userStatuses,
  onSearchChange,
  onCloseMobileMenu,
  onSelectDm,
  onSelectServer,
  onSelectDmUser,
  onSelectChannel,
  onOpenServerModal,
  onOpenChannelModal,
  onOpenProfileModal,
  onOpenServerSettings,
  onUpdateServer,
  onCopyInvite,
  onLogout,
}: ChatSidebarProps) {
  const isDmMode = activeNav === "dm";
  const currentServer =
    servers.find((s) => s.id === activeNav) ?? servers[0] ?? null;

  const [editingChannelId, setEditingChannelId] = useState<string | null>(null);
  const [editingChannelName, setEditingChannelName] = useState("");
  const [channelBusy, setChannelBusy] = useState(false);

  const isServerOwner = Boolean(
    currentServer &&
      (!currentServer.ownerId || currentServer.ownerId === user.id)
  );

  const userRoleIds = currentServer?.memberRoles?.[user.id] ?? [];
  const userRoles = (currentServer?.roles ?? []).filter((r) =>
    userRoleIds.includes(r.id)
  );

  const canManageServer =
    isServerOwner || userRoles.some((r) => r.permissions.manageServer);

  const canManageRoles =
    isServerOwner || userRoles.some((r) => r.permissions.manageRoles);

  const canManageChannels =
    isServerOwner || userRoles.some((r) => r.permissions.manageChannels);

  const canCreateInvite =
    isServerOwner ||
    userRoles.length === 0 ||
    userRoles.some((r) => r.permissions.createInvite);

  const visibleChannels = (currentServer?.channels ?? []).filter((channel) => {
    if (isServerOwner) return true;
    const allowed = channel.allowedRoleIds ?? [];
    if (allowed.length === 0) return true;
    return allowed.some((roleId) => userRoleIds.includes(roleId));
  });
  const serverMembers = currentServer
    ? allUsers
        .filter(
          (member) =>
            currentServer.members?.includes("*") ||
            currentServer.members?.includes(member.id) ||
            currentServer.ownerId === member.id
        )
        .sort((a, b) => {
          const aOnline = userStatuses[a.id] === "online";
          const bOnline = userStatuses[b.id] === "online";
          if (aOnline !== bOnline) return aOnline ? -1 : 1;
          return a.name.localeCompare(b.name);
        })
    : [];

  const totalDmUnread = useMemo(() => {
    return Object.entries(unreadCounts).reduce((sum, [roomId, count]) => {
      if (!roomId.startsWith("dm_")) return sum;
      const ids = roomId.replace("dm_", "").split("_");
      return ids.includes(user.id) ? sum + count : sum;
    }, 0);
  }, [unreadCounts, user.id]);

  const getServerUnreadCount = (server: ExtendedServer): number => {
    const owner = !server.ownerId || server.ownerId === user.id;
    const roleIds = server.memberRoles?.[user.id] ?? [];

    return server.channels.reduce((sum, ch) => {
      const allowed = ch.allowedRoleIds ?? [];
      const accessible =
        owner ||
        allowed.length === 0 ||
        allowed.some((roleId) => roleIds.includes(roleId));
      return accessible ? sum + (unreadCounts[ch.id] ?? 0) : sum;
    }, 0);
  };

  const handleRenameChannel = async (channelId: string) => {
    if (!currentServer || !editingChannelName.trim() || channelBusy) {
      setEditingChannelId(null);
      return;
    }

    setChannelBusy(true);
    try {
      const res = await fetch("/api/servers/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serverId: currentServer.id,
          userId: user.id,
          renameChannel: { id: channelId, name: editingChannelName.trim() },
        }),
      });
      const data = await res.json();
      if (res.ok && data.server) {
        onUpdateServer(data.server);
      }
    } finally {
      setChannelBusy(false);
      setEditingChannelId(null);
    }
  };

  const handleDeleteChannel = async (channelId: string) => {
    if (!currentServer || currentServer.channels.length <= 1 || channelBusy)
      return;

    setChannelBusy(true);
    try {
      const res = await fetch("/api/servers/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serverId: currentServer.id,
          userId: user.id,
          deleteChannelId: channelId,
        }),
      });
      const data = await res.json();
      if (res.ok && data.server) {
        onUpdateServer(data.server);
      }
    } finally {
      setChannelBusy(false);
      setEditingChannelId(null);
    }
  };

  return (
    <>
      {mobileMenuOpen && (
        <div
          onClick={onCloseMobileMenu}
          className="fixed inset-0 z-20 bg-black/60 backdrop-blur-xs md:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-30 flex transition-transform duration-200 md:static md:translate-x-0 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* 1. Server Rail (Paling Kiri) */}
        <div className="flex w-[68px] flex-col items-center gap-2.5 overflow-y-auto border-r border-zinc-900 bg-zinc-950 py-3">
          <div className="relative flex w-full items-center justify-center">
            <span
              className={`absolute left-0 w-1 rounded-r-full bg-white transition-all ${
                isDmMode ? "h-8" : "h-0"
              }`}
            />
            <button
              onClick={onSelectDm}
              title="Direct Messages"
              className={`relative flex h-12 w-12 items-center justify-center transition-all ${
                isDmMode
                  ? "rounded-2xl bg-indigo-600 text-white"
                  : "rounded-3xl bg-zinc-800/90 text-zinc-300 hover:rounded-2xl hover:bg-indigo-600 hover:text-white"
              }`}
            >
              <ChatRoundLineLinear size={24} />

              {totalDmUnread > 0 && (
                <span className="absolute -top-1 -right-1 inline-flex min-w-4.5 items-center justify-center rounded-full bg-red-600 px-1 py-0.5 text-[10px] leading-none font-bold text-white ring-2 ring-zinc-950">
                  {formatBadgeCount(totalDmUnread)}
                </span>
              )}
            </button>
          </div>

          <div className="h-[2px] w-8 shrink-0 rounded-full bg-zinc-800" />

          {servers.map((server) => {
            const isActive = !isDmMode && server.id === currentServer?.id;
            const serverUnread = getServerUnreadCount(server);

            return (
              <div
                key={server.id}
                className="relative flex w-full shrink-0 items-center justify-center"
              >
                <span
                  className={`absolute left-0 w-1 rounded-r-full bg-white transition-all ${
                    isActive ? "h-8" : "h-0"
                  }`}
                />
                <button
                  onClick={() => {
                    setEditingChannelId(null);
                    onSelectServer(server);
                  }}
                  title={server.name}
                  className={`relative flex h-12 w-12 items-center justify-center overflow-visible text-sm font-bold transition-all ${
                    isActive
                      ? `rounded-2xl text-white ${server.iconColor || "bg-indigo-600"}`
                      : "rounded-3xl bg-zinc-800/90 text-zinc-300 hover:rounded-2xl hover:bg-indigo-600 hover:text-white"
                  }`}
                >
                  <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-[inherit]">
                    {server.iconUrl ? (
                      <img
                        src={server.iconUrl}
                        alt={server.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      server.initials
                    )}
                  </span>

                  {serverUnread > 0 && (
                    <span className="absolute -top-1 -right-1 inline-flex min-w-4.5 items-center justify-center rounded-full bg-red-600 px-1 py-0.5 text-[10px] leading-none font-bold text-white ring-2 ring-zinc-950">
                      {formatBadgeCount(serverUnread)}
                    </span>
                  )}
                </button>
              </div>
            );
          })}

          <button
            onClick={onOpenServerModal}
            title="Buat atau Gabung Server"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-3xl bg-zinc-800/90 text-xl font-medium text-emerald-400 transition-all hover:rounded-2xl hover:bg-emerald-600 hover:text-white"
          >
            <AddSquareLinear size={20} />
          </button>
        </div>

        {/* 2. Sidebar Tengah */}
        <div className="flex w-60 flex-col border-r border-zinc-800/80 bg-zinc-900">
          <div className="relative flex h-13 items-center justify-between overflow-hidden border-b border-zinc-800/80 px-4 font-semibold text-white">
            {!isDmMode && currentServer?.bannerUrl && (
              <img
                src={currentServer.bannerUrl}
                alt="Server Banner"
                className="absolute inset-0 h-full w-full object-cover opacity-35"
              />
            )}

            <div className="relative flex min-w-0 flex-1 items-center justify-between gap-2">
              {isDmMode ? (
                <span className="truncate">Direct Messages</span>
              ) : currentServer ? (
                canManageServer || canManageRoles ? (
                  <button
                    type="button"
                    onClick={onOpenServerSettings}
                    title="Server Settings"
                    className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-md py-1 text-left transition hover:text-zinc-200"
                  >
                    <span className="truncate">{currentServer.name}</span>
                    <span className="shrink-0 rounded bg-black/40 px-1.5 py-0.5 text-xs text-zinc-300 hover:bg-black/60 hover:text-white">
                      <SettingsLinear size={16} />
                    </span>
                  </button>
                ) : (
                  <span className="truncate py-1">{currentServer.name}</span>
                )
              ) : (
                <span className="truncate">Servers</span>
              )}

              <button
                onClick={onCloseMobileMenu}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white md:hidden"
                aria-label="Tutup menu"
              >
                <CloseLinear size={16} />
              </button>
            </div>
          </div>

          <div className="flex-1 space-y-1 overflow-y-auto px-2 py-3">
            {isDmMode ? (
              <>
                <div className="px-1 pb-2">
                  <div className="relative flex items-center">
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => onSearchChange(e.target.value)}
                      placeholder="Cari user..."
                      className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 pr-7 text-xs text-zinc-100 placeholder-zinc-500 transition focus:border-zinc-600 focus:outline-none"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => onSearchChange("")}
                        aria-label="Hapus pencarian"
                        className="absolute right-2 text-xs text-zinc-500 hover:text-zinc-300"
                      >
                        <CloseLinear size={13} />
                      </button>
                    )}
                  </div>
                </div>

                <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Private Chats ({filteredUsers.length})
                </p>

                {filteredUsers.length === 0 ? (
                  <p className="px-2 py-4 text-xs text-zinc-500">
                    {searchQuery
                      ? `User "${searchQuery}" tidak ditemukan.`
                      : "Belum ada user lain yang terdaftar."}
                  </p>
                ) : (
                  filteredUsers.map((target) => {
                    const isSelected = target.id === activeDmUserId;
                    const dmRoomId = `dm_${[user.id, target.id].sort().join("_")}`;
                    const dmUnread = unreadCounts[dmRoomId] ?? 0;
                    const targetStatus = userStatuses[target.id] ?? "offline";

                    return (
                      <button
                        key={target.id}
                        onClick={() => {
                          onSelectDmUser(target.id);
                          onCloseMobileMenu();
                        }}
                        className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition ${
                          isSelected
                            ? "bg-zinc-800 text-white"
                            : "text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200"
                        }`}
                      >
                        <div className="relative h-8 w-8 shrink-0">
                          <div
                            className={`flex h-full w-full items-center justify-center overflow-hidden rounded-full text-xs font-bold uppercase text-white ${
                              target.avatarColor || "bg-zinc-700"
                            }`}
                          >
                            {target.avatarUrl ? (
                              <img
                                src={target.avatarUrl}
                                alt={target.name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              target.name.slice(0, 2)
                            )}
                          </div>
                          <span
                            title={targetStatus}
                            className={`absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full border-2 border-zinc-900 ${
                              targetStatus === "online"
                                ? "bg-emerald-500"
                                : targetStatus === "away"
                                  ? "bg-amber-400"
                                  : "bg-zinc-600"
                            }`}
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-sm font-medium">
                              {target.name}
                            </p>
                            <span className="shrink-0 text-[10px] text-zinc-500">
                              {targetStatus[0].toUpperCase() +
                                targetStatus.slice(1)}
                            </span>
                          </div>
                          <p className="truncate text-[11px] text-zinc-500">
                            {target.lastMessage || target.bio || target.email}
                          </p>
                        </div>

                        {dmUnread > 0 && (
                          <span className="ml-auto inline-flex min-w-5 shrink-0 items-center justify-center rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {formatBadgeCount(dmUnread)}
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </>
            ) : currentServer ? (
              <>
                {canCreateInvite && (
                  <div className="mb-2 flex items-center justify-between rounded-md border border-zinc-800/80 bg-zinc-950/60 px-2.5 py-1.5">
                    <div className="text-[11px] text-zinc-400">
                      Invite:{" "}
                      <span className="font-mono font-semibold text-zinc-200">
                        {currentServer.inviteCode}
                      </span>
                    </div>
                    <button
                      onClick={onCopyInvite}
                      className="rounded bg-zinc-800 px-2 py-0.5 text-[10px] font-medium text-zinc-300 hover:bg-zinc-700 hover:text-white"
                    >
                      {copiedInvite ? "Disalin!" : "Salin"}
                    </button>
                  </div>
                )}

                <div className="flex items-center justify-between px-2 pb-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Channels
                  </p>
                  {canManageChannels && (
                    <button
                      onClick={onOpenChannelModal}
                      title="Buat Channel Baru"
                      className="text-base leading-none text-zinc-400 transition hover:text-white"
                    >
                      <AddSquareLinear size={15} />
                    </button>
                  )}
                </div>

                {visibleChannels.map((channel) => {
                  const isSelected = channel.id === activeChannelId;
                  const isEditingThis = editingChannelId === channel.id;
                  const isPrivate = Boolean(channel.allowedRoleIds?.length);
                  const chUnread = unreadCounts[channel.id] ?? 0;

                  if (isEditingThis) {
                    return (
                      <div
                        key={channel.id}
                        className="rounded-md border border-zinc-700 bg-zinc-950 p-2"
                      >
                        <div className="flex items-center gap-1">
                          <span className="text-xs text-zinc-500">
                            {channel.type === "voice" ? (
                              <VolumeLoudLinear size={15} />
                            ) : isPrivate ? (
                              <LockKeyholeLinear size={15} />
                            ) : (
                              <HashtagLinear size={15} />
                            )}
                          </span>
                          <input
                            type="text"
                            autoFocus
                            value={editingChannelName}
                            onChange={(e) =>
                              setEditingChannelName(e.target.value)
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleRenameChannel(channel.id);
                              } else if (e.key === "Escape") {
                                setEditingChannelId(null);
                              }
                            }}
                            className="min-w-0 flex-1 rounded bg-zinc-900 px-1.5 py-1 text-xs text-white focus:outline-none"
                          />
                        </div>
                        <div className="mt-1.5 flex items-center justify-between">
                          {currentServer.channels.length > 1 ? (
                            <button
                              type="button"
                              onClick={() => handleDeleteChannel(channel.id)}
                              disabled={channelBusy}
                              className="text-[11px] font-medium text-red-400 hover:text-red-300"
                            >
                              Hapus
                            </button>
                          ) : (
                            <span />
                          )}
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingChannelId(null)}
                              className="px-1.5 py-0.5 text-[11px] text-zinc-400 hover:text-white"
                            >
                              Batal
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRenameChannel(channel.id)}
                              disabled={channelBusy}
                              className="rounded bg-indigo-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-indigo-500"
                            >
                              Simpan
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={channel.id}
                      className={`group flex items-center justify-between rounded-md px-2.5 py-1.5 text-sm font-medium transition ${
                        isSelected
                          ? "bg-zinc-800 text-white"
                          : "text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectChannel(channel.id);
                          onCloseMobileMenu();
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <span className="text-sm leading-none text-zinc-500">
                          {channel.type === "voice" ? (
                            <VolumeLoudLinear size={15} />
                          ) : isPrivate ? (
                            <LockKeyholeLinear size={15} />
                          ) : (
                            <HashtagLinear size={15} />
                          )}
                        </span>
                        <span className="truncate">{channel.name}</span>

                        {chUnread > 0 && (
                          <span className="ml-auto inline-flex min-w-5 shrink-0 items-center justify-center rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {formatBadgeCount(chUnread)}
                          </span>
                        )}
                      </button>

                      {canManageChannels && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingChannelId(channel.id);
                            setEditingChannelName(channel.name);
                          }}
                          title="Edit Channel"
                          className="ml-1 shrink-0 rounded p-1 text-xs text-zinc-400 opacity-0 transition hover:bg-zinc-700 hover:text-white group-hover:opacity-100"
                        >
                          <SettingsLinear size={15} />
                        </button>
                      )}
                    </div>
                  );
                })}

                <div className="mt-4 border-t border-zinc-800/80 pt-3">
                  <p className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Members — {serverMembers.length}
                  </p>
                  {serverMembers.length === 0 ? (
                    <p className="px-2 py-2 text-xs text-zinc-500">
                      Belum ada anggota.
                    </p>
                  ) : (
                    <div className="space-y-0.5">
                      {serverMembers.map((member) => {
                        const memberRoles = (currentServer?.roles ?? []).filter(
                          (role) =>
                            (currentServer?.memberRoles?.[member.id] ?? []).includes(
                              role.id
                            )
                        );
                        const status = userStatuses[member.id] ?? "offline";
                        return (
                          <div
                            key={member.id}
                            className="flex items-center gap-2 rounded-md px-2 py-1.5"
                            title={memberRoles.map((role) => role.name).join(", ")}
                          >
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${
                                status === "online"
                                  ? "bg-emerald-500"
                                  : status === "away"
                                    ? "bg-amber-400"
                                    : "bg-zinc-600"
                              }`}
                            />
                            <span className="min-w-0 flex-1 truncate text-xs text-zinc-300">
                              {member.name}
                            </span>
                            {memberRoles[0] && (
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${memberRoles[0].color}`}
                                aria-label={memberRoles[0].name}
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>

          {/* User Profile Bar */}
          <div className="relative overflow-hidden border-t border-zinc-800/80 bg-zinc-950">
            {user.bannerUrl ? (
              <img
                src={user.bannerUrl}
                alt="Banner"
                className="absolute inset-0 h-full w-full object-cover opacity-40"
              />
            ) : (
              <div
                className={`absolute inset-0 opacity-35 ${
                  user.bannerColor || "bg-zinc-900"
                }`}
              />
            )}

            <div className="relative flex items-center justify-between gap-1.5 bg-zinc-950/60 p-2.5 backdrop-blur-[2px]">
              <button
                type="button"
                onClick={onOpenProfileModal}
                title="Edit Profile"
                className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md p-1 text-left transition hover:bg-white/10"
              >
                <div className="relative h-9 w-9 shrink-0">
                  <div
                    className={`flex h-full w-full items-center justify-center overflow-hidden rounded-full text-xs font-bold uppercase text-white ${
                      user.avatarColor || "bg-indigo-600"
                    }`}
                  >
                    {user.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt={user.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      user.name.slice(0, 2)
                    )}
                  </div>
                  <span
                    title="Online"
                    className="absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full border-2 border-zinc-950 bg-emerald-500"
                  />
                </div>

                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-white">
                    {user.name}
                  </p>
                  <p className="truncate text-[11px] text-zinc-300">
                    Online • {user.bio || user.role}
                  </p>
                </div>
              </button>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={onLogout}
                  title="Logout"
                  className="rounded-md px-2 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-red-950/80 hover:text-red-300"
                >
                  Logout
                </button>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}