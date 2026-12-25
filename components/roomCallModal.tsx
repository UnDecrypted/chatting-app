"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AddSquareLinear,
  CameraLinear,
  CameraOffLinear,
  MicrophoneLinear,
  UserLinear,
  VolumeCrossLinear,
} from "@icons-d2/react";
import type { CallMediaType, RemotePeer } from "@/hooks/useRoomCall";
import type { SafeUser } from "@/components/chat/types";

interface RoomCallModalProps {
  roomId: string | null;
  callType: CallMediaType;
  localUserName: string;
  localStream: MediaStream | null;
  peers: RemotePeer[];
  availableUsers?: SafeUser[];
  isMuted: boolean;
  isCameraOff: boolean;
  isScreenSharing?: boolean;
  onInviteUser?: (targetUserId: string) => void | Promise<void>;
  onLeave: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onToggleScreenShare?: () => void | Promise<void>;
}

function PeerTile({
  label,
  stream,
  callType,
  isLocal = false,
  isCameraOff = false,
  isMuted = false,
  isScreenSharing = false,
}: {
  label: string;
  stream: MediaStream | null;
  callType: CallMediaType;
  isLocal?: boolean;
  isCameraOff?: boolean;
  isMuted?: boolean;
  isScreenSharing?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const hasVideoTrack = Boolean(
    stream?.getVideoTracks().some((track) => track.readyState === "live")
  );
  const showVideo =
    (callType === "video" || isScreenSharing || hasVideoTrack) &&
    Boolean(stream) &&
    (!isLocal || isScreenSharing || !isCameraOff);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = showVideo ? stream : null;
    }
    if (!isLocal && audioRef.current) {
      audioRef.current.srcObject = stream;
    }
  }, [stream, showVideo, isLocal]);

  return (
    <div className="relative flex min-h-36 flex-col justify-between overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 p-3">
      {!isLocal && <audio ref={audioRef} autoPlay playsInline className="hidden" />}

      {isMuted && (
        <span className="absolute top-2.5 left-2.5 z-10 rounded-full bg-rose-950/90 px-2 py-0.5 text-[10px] font-semibold text-rose-300 ring-1 ring-rose-500/40">
          <span className="flex items-center gap-1">
            <VolumeCrossLinear size={13} />
            Mute
          </span>
        </span>
      )}

      {showVideo ? (
        <div className="relative flex h-40 w-full items-center justify-center overflow-hidden rounded-lg bg-zinc-900">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted={isLocal}
            className="h-full w-full object-cover"
          />
        </div>
      ) : callType === "video" ? (
        <div className="relative flex h-40 w-full items-center justify-center overflow-hidden rounded-lg bg-zinc-900">
          <div className="flex flex-col items-center gap-1.5 text-zinc-400">
            {isCameraOff ? (
              <CameraOffLinear size={28} />
            ) : (
              <UserLinear size={28} />
            )}
            <span className="text-xs">
              {isCameraOff ? "Kamera mati" : "Menunggu video..."}
            </span>
          </div>
        </div>
      ) : (
        <div className="flex h-24 items-center justify-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-600/20 text-xl text-indigo-300">
            <MicrophoneLinear size={22} />
          </div>
        </div>
      )}

      <div className="mt-2 flex items-center justify-between gap-2 text-xs">
        <span className="truncate font-medium text-zinc-200">
          {label} {isLocal ? "(Kamu)" : ""}
        </span>
        <span className="shrink-0 text-[11px] text-emerald-400">
          {isScreenSharing
            ? "Layar"
            : stream
              ? "Aktif"
              : "Menyambung..."}
        </span>
      </div>
    </div>
  );
}

export function RoomCallModal({
  roomId,
  callType,
  localUserName,
  localStream,
  peers,
  availableUsers = [],
  isMuted,
  isCameraOff,
  isScreenSharing = false,
  onInviteUser,
  onLeave,
  onToggleMute,
  onToggleCamera,
  onToggleScreenShare,
}: RoomCallModalProps) {
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteSearch, setInviteSearch] = useState("");
  const [invitedIds, setInvitedIds] = useState<Record<string, boolean>>({});

  const activePeerIds = useMemo(
    () => new Set(peers.map((p) => p.userId)),
    [peers]
  );

  const filteredCandidates = useMemo(() => {
    const q = inviteSearch.trim().toLowerCase();
    return availableUsers.filter((u) => {
      if (activePeerIds.has(u.id)) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
      );
    });
  }, [availableUsers, activePeerIds, inviteSearch]);

  if (!roomId) return null;

  const totalParticipants = peers.length + 1;

  const handleInviteClick = async (targetUserId: string) => {
    if (!onInviteUser) return;
    setInvitedIds((prev) => ({ ...prev, [targetUserId]: true }));
    await onInviteUser(targetUserId);
    setTimeout(() => {
      setInvitedIds((prev) => {
        const next = { ...prev };
        delete next[targetUserId];
        return next;
      });
    }, 2500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs">
      <div className="relative flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 text-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-bold text-white">
              {callType === "video" ? "Video Room" : "Voice Room"} •{" "}
              {totalParticipants} Peserta
            </h3>
            <p className="text-[11px] text-zinc-400">Room: {roomId}</p>
          </div>
          <button
            type="button"
            onClick={onLeave}
            className="rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-500"
          >
            Keluar Room
          </button>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-3 overflow-y-auto p-5 sm:grid-cols-2 lg:grid-cols-3">
          <PeerTile
            label={localUserName}
            stream={localStream}
            callType={callType}
            isLocal
            isCameraOff={isCameraOff}
            isMuted={isMuted}
            isScreenSharing={isScreenSharing}
          />

          {peers.map((peer) => (
            <PeerTile
              key={peer.userId}
              label={peer.userName}
              stream={peer.stream}
              callType={callType}
              isMuted={Boolean(peer.isMuted)}
            />
          ))}
        </div>

        {inviteOpen && (
          <div className="border-t border-zinc-800 bg-zinc-950/95 px-5 py-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-200">
                Undang Orang ke Panggilan
              </span>
              <button
                type="button"
                onClick={() => {
                  setInviteOpen(false);
                  setInviteSearch("");
                }}
                className="rounded px-2 py-0.5 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                Tutup
              </button>
            </div>

            <input
              type="text"
              value={inviteSearch}
              onChange={(e) => setInviteSearch(e.target.value)}
              placeholder="Cari nama pengguna..."
              className="mb-2.5 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 focus:border-zinc-600 focus:outline-none"
            />

            <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
              {filteredCandidates.length === 0 ? (
                <p className="py-2 text-center text-xs text-zinc-500">
                  Tidak ada pengguna lain yang bisa diundang.
                </p>
              ) : (
                filteredCandidates.map((candidate) => {
                  const alreadySent = Boolean(invitedIds[candidate.id]);
                  return (
                    <div
                      key={candidate.id}
                      className="flex items-center justify-between rounded-lg border border-zinc-800/80 bg-zinc-900 px-3 py-1.5 text-xs"
                    >
                      <span className="truncate font-medium text-zinc-200">
                        {candidate.name}
                      </span>
                      <button
                        type="button"
                        disabled={alreadySent || !onInviteUser}
                        onClick={() => void handleInviteClick(candidate.id)}
                        className="rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-indigo-500 disabled:bg-emerald-700 disabled:text-emerald-100"
                      >
                        {alreadySent ? "Terundang" : "Undang"}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3 border-t border-zinc-800 bg-zinc-950/70 px-5 py-3.5">
          <button
            type="button"
            onClick={onToggleMute}
            className="rounded-full bg-zinc-800 px-4 py-2 text-xs font-medium text-zinc-100 transition hover:bg-zinc-700"
          >
            {isMuted ? (
              <span className="flex items-center gap-1.5">
                <VolumeCrossLinear size={15} />
                Unmute Mic
              </span>
            ) : (
              <span className="flex items-center gap-1.5">
                <MicrophoneLinear size={15} />
                Mute Mic
              </span>
            )}
          </button>

          {callType === "video" && (
            <button
              type="button"
              onClick={onToggleCamera}
              className="rounded-full bg-zinc-800 px-4 py-2 text-xs font-medium text-zinc-100 transition hover:bg-zinc-700"
            >
              <span className="flex items-center gap-1.5">
                {isCameraOff ? (
                  <CameraOffLinear size={15} />
                ) : (
                  <CameraLinear size={15} />
                )}
                {isCameraOff ? "Nyalakan Kamera" : "Matikan Kamera"}
              </span>
            </button>
          )}

          {onToggleScreenShare && (
            <button
              type="button"
              onClick={() => void onToggleScreenShare()}
              className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
                isScreenSharing
                  ? "bg-amber-600 text-white hover:bg-amber-500"
                  : "bg-zinc-800 text-zinc-100 hover:bg-zinc-700"
              }`}
            >
              {isScreenSharing ? "Stop Share" : "Share Layar"}
            </button>
          )}

          {onInviteUser && (
            <button
              type="button"
              onClick={() => setInviteOpen((prev) => !prev)}
              className="rounded-full bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500"
            >
              <span className="flex items-center gap-1.5">
                <AddSquareLinear size={15} />
                Tambah Orang
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onLeave}
            className="rounded-full bg-rose-600 px-5 py-2 text-xs font-semibold text-white transition hover:bg-rose-500"
          >
            Keluar
          </button>
        </div>
      </div>
    </div>
  );
}