"use client";

import { useEffect, useState } from "react";
import { CloseLinear } from "@icons-d2/react";
import type { ServerRole } from "@/app/api/servers/settings/route";
import type { SafeUser } from "./types";

export type PresenceStatus = "online" | "away" | "offline";

interface UserProfilePopoutProps {
  targetUser: SafeUser | null;
  currentUserId?: string;
  currentUserName?: string;
  currentUserRole?: string;
  presenceStatus?: PresenceStatus;
  anchorRect: DOMRect | null;
  isOwner?: boolean;
  serverName?: string;
  serverRoles?: ServerRole[];
  onClose: () => void;
  onStartDm?: (userId: string) => void;
  onDmSent?: (targetUserId: string, text: string, createdAt: string) => void;
}

const CARD_WIDTH = 312;
const ESTIMATED_HEIGHT = 420;
const GAP = 10;

function getPresenceMeta(status: PresenceStatus) {
  if (status === "online") {
    return {
      label: "Online",
      dotClass: "bg-emerald-500",
      textClass: "text-emerald-400",
    };
  }
  if (status === "away") {
    return {
      label: "Away",
      dotClass: "bg-amber-400",
      textClass: "text-amber-400",
    };
  }
  return {
    label: "Offline",
    dotClass: "bg-zinc-500",
    textClass: "text-zinc-400",
  };
}

export default function UserProfilePopout({
  targetUser,
  currentUserId,
  currentUserName,
  currentUserRole,
  presenceStatus = "offline",
  anchorRect,
  isOwner = false,
  serverName,
  serverRoles = [],
  onClose,
  onStartDm,
  onDmSent,
}: UserProfilePopoutProps) {
  const [coords, setCoords] = useState<{ left: number; top: number }>({
    left: 24,
    top: 24,
  });
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [dmText, setDmText] = useState("");
  const [sendingDm, setSendingDm] = useState(false);
  const [dmStatus, setDmStatus] = useState<{
    message: string;
    ok: boolean;
  } | null>(null);

  useEffect(() => {
    if (!targetUser || !anchorRect) return;

    const frameId = window.requestAnimationFrame(() => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      let left = anchorRect.right + GAP;
      if (left + CARD_WIDTH > vw - 12) {
        left = anchorRect.left - CARD_WIDTH - GAP;
      }
      left = Math.max(12, Math.min(left, vw - CARD_WIDTH - 12));

      let top = anchorRect.top - 8;
      if (top + ESTIMATED_HEIGHT > vh - 12) {
        top = Math.max(12, anchorRect.bottom - ESTIMATED_HEIGHT);
      }
      top = Math.max(12, Math.min(top, vh - ESTIMATED_HEIGHT - 12));

      setCoords({ left, top });
      setCopiedEmail(false);
      setDmText("");
      setDmStatus(null);
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [targetUser, anchorRect]);

  useEffect(() => {
    if (!targetUser) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [targetUser, onClose]);

  if (!targetUser) return null;

  const isSelf = Boolean(currentUserId && targetUser.id === currentUserId);
  const effectiveStatus: PresenceStatus = isSelf ? "online" : presenceStatus;
  const presence = getPresenceMeta(effectiveStatus);

  const initials = targetUser.name
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const handleCopyEmail = () => {
    if (!targetUser.email) return;
    navigator.clipboard.writeText(targetUser.email);
    setCopiedEmail(true);
    setTimeout(() => setCopiedEmail(false), 1800);
  };

  const handleQuickDm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dmText.trim() || !currentUserId || isSelf || sendingDm) return;

    setSendingDm(true);
    setDmStatus(null);
    const textToSend = dmText.trim();
    const dmRoomId = `dm_${[currentUserId, targetUser.id].sort().join("_")}`;

    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: dmRoomId,
          senderId: currentUserId,
          sender: currentUserName || "User",
          role: currentUserRole || "member",
          text: textToSend,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setDmText("");
        setDmStatus({ message: "Pesan DM terkirim", ok: true });
        onDmSent?.(
          targetUser.id,
          data.message?.text ?? textToSend,
          data.message?.createdAt ?? new Date().toISOString()
        );
      } else {
        setDmStatus({ message: "Gagal mengirim DM", ok: false });
      }
    } catch {
      setDmStatus({ message: "Terjadi kesalahan jaringan", ok: false });
    } finally {
      setSendingDm(false);
    }
  };

  return (
    <>
      <div
        onClick={onClose}
        className="fixed inset-0 z-40 bg-transparent"
      />

      <div
        onClick={(e) => e.stopPropagation()}
        style={{ left: `${coords.left}px`, top: `${coords.top}px` }}
        className="fixed z-50 w-[312px] overflow-hidden rounded-2xl border border-zinc-700/90 bg-zinc-900 shadow-2xl ring-1 ring-black/50"
      >
        {/* Banner di belakang PFP */}
        <div
          className={`relative z-0 h-24 w-full ${
            targetUser.bannerColor || "bg-indigo-600"
          }`}
        >
          {targetUser.bannerUrl && (
            <img
              src={targetUser.bannerUrl}
              alt={`${targetUser.name} banner`}
              className="h-full w-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-zinc-900/50 to-transparent" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup profil"
            className="absolute top-2.5 right-2.5 z-20 flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-[11px] text-zinc-200 transition hover:bg-black/80 hover:text-white"
          >
            <CloseLinear size={14} />
          </button>
        </div>

        {/* Konten Popout */}
        <div className="relative z-10 px-3.5 pb-3.5">
          <div className="-mt-10 mb-2.5 flex items-end justify-between">
            <div className="relative z-10">
              <div
                className={`flex h-18 w-18 items-center justify-center overflow-hidden rounded-full border-4 border-zinc-900 text-lg font-bold uppercase text-white shadow-lg ${
                  targetUser.avatarColor || "bg-indigo-600"
                }`}
              >
                {targetUser.avatarUrl ? (
                  <img
                    src={targetUser.avatarUrl}
                    alt={targetUser.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  initials
                )}
              </div>
              <span
                title={presence.label}
                className={`absolute right-0.5 bottom-0.5 h-4 w-4 rounded-full border-3 border-zinc-900 ${presence.dotClass}`}
              />
            </div>

            {onStartDm && !isSelf && (
              <button
                type="button"
                onClick={() => {
                  onStartDm(targetUser.id);
                  onClose();
                }}
                className="rounded-lg bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:bg-zinc-700 hover:text-white"
              >
                Buka Room DM
              </button>
            )}
          </div>

          {/* Kartu Informasi Utama */}
          <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950 p-3.5">
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="truncate text-base font-bold text-white">
                  {targetUser.name}
                </h3>
                {isOwner && (
                  <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold text-amber-400">
                    OWNER
                  </span>
                )}
                {targetUser.role === "admin" && (
                  <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-indigo-300">
                    Admin
                  </span>
                )}
              </div>

              <div className="mt-1 flex items-center gap-1.5 text-[11px]">
                <span className={`h-2 w-2 rounded-full ${presence.dotClass}`} />
                <span className={`font-medium ${presence.textClass}`}>
                  {presence.label}
                </span>
                <span className="text-zinc-500">•</span>
                <span className="truncate text-zinc-400">
                  Akun {targetUser.role === "admin" ? "Admin" : "Member"}
                  {serverName ? ` • ${serverName}` : ""}
                </span>
              </div>
            </div>

            {/* Email + Salin */}
            {targetUser.email && (
              <div className="border-t border-zinc-800/80 pt-2.5">
                <p className="text-[9px] font-semibold tracking-wider text-zinc-500 uppercase">
                  Email
                </p>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <p className="truncate text-xs text-zinc-300">
                    {targetUser.email}
                  </p>
                  <button
                    type="button"
                    onClick={handleCopyEmail}
                    className="shrink-0 rounded bg-zinc-800 px-2 py-0.5 text-[10px] font-medium text-zinc-300 transition hover:bg-zinc-700 hover:text-white"
                  >
                    {copiedEmail ? "Tersalin" : "Salin"}
                  </button>
                </div>
              </div>
            )}

            {/* Roles di Server */}
            <div className="border-t border-zinc-800/80 pt-2.5">
              <p className="mb-1.5 text-[9px] font-semibold tracking-wider text-zinc-500 uppercase">
                Roles ({serverRoles.length})
              </p>
              {serverRoles.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {serverRoles.map((role) => (
                    <span
                      key={role.id}
                      className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] font-medium text-zinc-200"
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${role.color}`}
                      />
                      {role.name}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-zinc-500">
                  {isOwner ? "Pembuat server" : "Belum memiliki role khusus"}
                </p>
              )}
            </div>

            {/* Kotak Kirim DM di bawah sendiri */}
            {!isSelf && currentUserId && (
              <div className="border-t border-zinc-800/80 pt-2.5">
                <form
                  onSubmit={handleQuickDm}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    value={dmText}
                    onChange={(e) => {
                      setDmText(e.target.value);
                      if (dmStatus) setDmStatus(null);
                    }}
                    placeholder={`Message @${targetUser.name}`}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!dmText.trim() || sendingDm}
                    className="shrink-0 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-40"
                  >
                    {sendingDm ? "..." : "Kirim"}
                  </button>
                </form>
                {dmStatus && (
                  <p
                    className={`mt-1 text-[10px] ${
                      dmStatus.ok ? "text-emerald-400" : "text-red-400"
                    }`}
                  >
                    {dmStatus.message}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}