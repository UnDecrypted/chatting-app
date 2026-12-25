"use client";

import { useEffect, useRef } from "react";
import { MicrophoneLinear } from "@icons-d2/react";
import type { CallStatus, CallType } from "@/hooks/useWebRTCCall";

interface CallModalProps {
  status: CallStatus;
  callType: CallType;
  peerName: string;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  isMuted: boolean;
  isCameraOff: boolean;
  onAccept: () => void;
  onEnd: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
}

export function CallModal({
  status,
  callType,
  peerName,
  localStream,
  remoteStream,
  isMuted,
  isCameraOff,
  onAccept,
  onEnd,
  onToggleMute,
  onToggleCamera,
}: CallModalProps) {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, status, callType]);

  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = callType === "video" ? remoteStream : null;
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = callType === "audio" ? remoteStream : null;
    }
  }, [remoteStream, status, callType]);

  if (status === "idle") return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-md rounded-2xl bg-zinc-900 p-6 text-white shadow-xl">
        <div className="text-center">
          <h3 className="text-lg font-semibold">{peerName}</h3>
          <p className="text-sm text-zinc-400">
            {status === "calling" && "Memanggil..."}
            {status === "incoming" &&
              `Panggilan ${callType === "video" ? "Video" : "Suara"} Masuk...`}
            {status === "connected" && "Terhubung"}
          </p>
        </div>

        {/* Audio & Video Stream */}
        <div className="relative my-4 overflow-hidden rounded-xl bg-zinc-800">
          <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

          {callType === "video" ? (
            <div className="relative h-64 w-full">
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className="h-full w-full object-cover"
              />
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className="absolute right-2 bottom-2 h-24 w-20 rounded-lg border border-zinc-600 object-cover"
              />
            </div>
          ) : (
            <div className="flex h-36 flex-col items-center justify-center gap-2 text-zinc-300">
              <MicrophoneLinear size={36} className="text-indigo-300" />
              <span className="text-xs text-zinc-400">
                {status === "connected" ? "Audio aktif" : "Menunggu audio..."}
              </span>
            </div>
          )}
        </div>

        {/* Tombol Kontrol */}
        <div className="flex justify-center gap-3">
          {status === "incoming" ? (
            <>
              <button
                type="button"
                onClick={onAccept}
                className="rounded-full bg-emerald-600 px-5 py-2.5 text-sm font-medium hover:bg-emerald-500"
              >
                Angkat
              </button>
              <button
                type="button"
                onClick={onEnd}
                className="rounded-full bg-rose-600 px-5 py-2.5 text-sm font-medium hover:bg-rose-500"
              >
                Tolak
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onToggleMute}
                className="rounded-full bg-zinc-700 px-4 py-2.5 text-sm hover:bg-zinc-600"
              >
                {isMuted ? "Unmute" : "Mute"}
              </button>
              {callType === "video" && (
                <button
                  type="button"
                  onClick={onToggleCamera}
                  className="rounded-full bg-zinc-700 px-4 py-2.5 text-sm hover:bg-zinc-600"
                >
                  {isCameraOff ? "Kamera On" : "Kamera Off"}
                </button>
              )}
              <button
                type="button"
                onClick={onEnd}
                className="rounded-full bg-rose-600 px-5 py-2.5 text-sm font-medium hover:bg-rose-500"
              >
                Tutup
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}