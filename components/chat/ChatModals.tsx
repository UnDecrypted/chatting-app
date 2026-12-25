"use client";

import { useState } from "react";
import {
  CheckLinear,
  CloseLinear,
  HashtagLinear,
  LockKeyholeLinear,
  VolumeLoudLinear,
} from "@icons-d2/react";
import type {
  ExtendedServer,
  ServerChannel,
} from "@/app/api/servers/settings/route";

interface ServerModalProps {
  open: boolean;
  userId: string;
  onClose: () => void;
  onSuccess: (server: ExtendedServer) => void;
}

export function ServerModal({
  open,
  userId,
  onClose,
  onSuccess,
}: ServerModalProps) {
  const [tab, setTab] = useState<"create" | "join">("create");
  const [serverName, setServerName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const payload =
        tab === "create"
          ? { action: "create", name: serverName, userId }
          : { action: "join", inviteCode, userId };

      const res = await fetch("/api/servers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Gagal memproses server.");
        return;
      }

      setServerName("");
      setInviteCode("");
      onSuccess(data.server);
      onClose();
    } catch {
      setError("Terjadi kesalahan jaringan.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-xs">
      <div className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">Tambah Server</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="text-zinc-400 hover:text-white"
          >
            <CloseLinear size={16} />
          </button>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-zinc-950 p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => {
              setTab("create");
              setError("");
            }}
            className={`rounded-md py-2 transition ${
              tab === "create"
                ? "bg-zinc-800 text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Buat Server Baru
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("join");
              setError("");
            }}
            className={`rounded-md py-2 transition ${
              tab === "join"
                ? "bg-zinc-800 text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Gabung Invite
          </button>
        </div>

        {error && (
          <p className="mb-3 rounded-lg border border-red-900/60 bg-red-950/50 px-3 py-2 text-xs text-red-300">
            {error}
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {tab === "create" ? (
            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Nama Server
              </label>
              <input
                type="text"
                required
                value={serverName}
                onChange={(e) => setServerName(e.target.value)}
                placeholder="Contoh: Komunitas Coding"
                className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:border-zinc-500 focus:outline-none"
              />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Kode Invite Server
              </label>
              <input
                type="text"
                required
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="Contoh: A1B2C3"
                className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-sm uppercase text-zinc-100 placeholder-zinc-500 focus:border-zinc-500 focus:outline-none"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
          >
            {loading
              ? "Memproses..."
              : tab === "create"
                ? "Buat Server"
                : "Gabung Server"}
          </button>
        </form>
      </div>
    </div>
  );
}

interface ChannelModalProps {
  open: boolean;
  server: ExtendedServer | null;
  userId: string;
  onClose: () => void;
  onSuccess: (updatedServer: ExtendedServer, newChannel: ServerChannel) => void;
}

export function ChannelModal({
  open,
  server,
  userId,
  onClose,
  onSuccess,
}: ChannelModalProps) {
  const [name, setName] = useState("");
  const [channelType, setChannelType] = useState<"text" | "voice">("text");
  const [isPrivate, setIsPrivate] = useState(false);
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  if (!open || !server) return null;

  const roles = server.roles ?? [];

  const toggleRole = (roleId: string) => {
    setSelectedRoleIds((prev) =>
      prev.includes(roleId)
        ? prev.filter((id) => id !== roleId)
        : [...prev, roleId]
    );
  };

  const handleClose = () => {
    setName("");
    setChannelType("text");
    setIsPrivate(false);
    setSelectedRoleIds([]);
    setError("");
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/servers/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serverId: server.id,
          userId,
          addChannel: {
            name: name.trim(),
            type: channelType,
            allowedRoleIds: isPrivate ? selectedRoleIds : [],
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Gagal membuat channel.");
        return;
      }

      const updatedServer: ExtendedServer = data.server;
      const createdChannel =
        updatedServer.channels[updatedServer.channels.length - 1];

      setName("");
      setIsPrivate(false);
      setSelectedRoleIds([]);
      if (createdChannel) {
        onSuccess(updatedServer, createdChannel);
      }
      onClose();
    } catch {
      setError("Terjadi kesalahan jaringan.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-xs">
      <div className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">
            Buat {channelType === "voice" ? "Voice" : "Text"} Channel
          </h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Tutup form channel"
            className="text-zinc-400 hover:text-white"
          >
            <CloseLinear size={16} />
          </button>
        </div>

        {error && (
          <p className="mb-3 rounded-lg border border-red-900/60 bg-red-950/50 px-3 py-2 text-xs text-red-300">
            {error}
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-2 rounded-lg bg-zinc-950 p-1">
            {(["text", "voice"] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setChannelType(type)}
                className={`rounded-md px-3 py-2 text-xs font-medium transition ${
                  channelType === type
                    ? "bg-zinc-800 text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <span className="flex items-center justify-center gap-1.5">
                  {type === "text" ? (
                    <HashtagLinear size={14} />
                  ) : (
                    <VolumeLoudLinear size={14} />
                  )}
                  {type === "text" ? "Text" : "Voice"}
                </span>
              </button>
            ))}
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-300">
              Nama {channelType === "voice" ? "Voice Channel" : "Text Channel"}
            </label>
            <div className="relative mt-1.5 flex items-center">
              <span className="absolute left-3 text-zinc-500">
                {channelType === "voice" ? (
                  <VolumeLoudLinear size={16} />
                ) : (
                  <HashtagLinear size={16} />
                )}
              </span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={channelType === "voice" ? "voice-lounge" : "pengumuman"}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 py-2 pr-3 pl-7 text-sm text-zinc-100 placeholder-zinc-500 focus:border-zinc-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Pengaturan akses channel */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3.5">
            <div
              onClick={() => setIsPrivate((prev) => !prev)}
              className="flex cursor-pointer items-center justify-between gap-3"
            >
              <div>
                <p className="text-xs font-semibold text-white">
                  <span className="flex items-center gap-1.5">
                    <LockKeyholeLinear size={14} />
                    Private Channel
                  </span>
                </p>
                <p className="text-[11px] text-zinc-400">
                  Hanya owner & role terpilih yang bisa melihat channel ini
                </p>
              </div>
              <button
                type="button"
                className={`h-5 w-9 shrink-0 rounded-full p-0.5 transition ${
                  isPrivate ? "bg-indigo-600" : "bg-zinc-700"
                }`}
              >
                <span
                  className={`block h-4 w-4 rounded-full bg-white transition-transform ${
                    isPrivate ? "translate-x-4" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            {isPrivate && (
              <div className="mt-3 border-t border-zinc-800 pt-3">
                <p className="mb-2 text-[11px] font-medium text-zinc-300">
                  Pilih role yang diizinkan:
                </p>
                {roles.length === 0 ? (
                  <p className="text-[11px] text-zinc-500">
                    Belum ada role di server ini. Hanya kamu (Owner) yang bisa melihatnya.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {roles.map((role) => {
                      const active = selectedRoleIds.includes(role.id);
                      return (
                        <button
                          key={role.id}
                          type="button"
                          onClick={() => toggleRole(role.id)}
                          className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                            active
                              ? "border-white/40 bg-zinc-800 text-white"
                              : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${role.color}`}
                          />
                          {role.name}
                          {active && <CheckLinear size={14} />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={loading || !name.trim()}
            className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
          >
            {loading ? "Menyimpan..." : "Buat Channel"}
          </button>
        </form>
      </div>
    </div>
  );
}