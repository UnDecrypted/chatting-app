"use client";

import { useCallback, useRef, useState } from "react";

export type CallStatus = "idle" | "calling" | "incoming" | "connected";
export type CallType = "audio" | "video";

export type SignalActionType =
  | "offer"
  | "answer"
  | "ice-candidate"
  | "reject"
  | "end";

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ],
};

export function useWebRTCCall(currentUser: { id: string; name: string } | null) {
  const [callStatus, setCallStatus] = useState<CallStatus>("idle");
  const [callType, setCallType] = useState<CallType>("audio");
  const [peerUser, setPeerUser] = useState<{ id: string; name: string } | null>(
    null
  );
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pendingOfferRef = useRef<RTCSessionDescriptionInit | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);

  const sendSignal = useCallback(
    async (payload: {
      type: SignalActionType;
      toUserId: string;
      callType?: CallType;
      data?: unknown;
    }) => {
      if (!currentUser?.id || !payload.toUserId) return;

      const response = await fetch("/api/call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          signalType: payload.type,
          fromUserId: currentUser.id,
          fromUserName: currentUser.name,
          toUserId: payload.toUserId,
          callType: payload.callType,
          data: payload.data,
        }),
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => null);
        console.error("Gagal mengirim sinyal call:", response.status, errBody);
      }
    },
    [currentUser]
  );

  const cleanup = useCallback(() => {
    pcRef.current?.close();
    pcRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    setLocalStream(null);
    setRemoteStream(null);
    setCallStatus("idle");
    setPeerUser(null);
    setIsMuted(false);
    setIsCameraOff(false);
    pendingOfferRef.current = null;
    pendingCandidatesRef.current = [];
  }, []);

  const createPeerConnection = useCallback(
    (targetUserId: string, type: CallType) => {
      const pc = new RTCPeerConnection(ICE_SERVERS);

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          void sendSignal({
            type: "ice-candidate",
            toUserId: targetUserId,
            callType: type,
            data: event.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (event) => {
        if (event.streams[0]) {
          setRemoteStream(event.streams[0]);
        }
      };

      pc.onconnectionstatechange = () => {
        if (["disconnected", "failed", "closed"].includes(pc.connectionState)) {
          cleanup();
        }
      };

      pcRef.current = pc;
      return pc;
    },
    [cleanup, sendSignal]
  );

  // 1. Mulai menelepon
  const startCall = useCallback(
    async (target: { id: string; name: string }, type: CallType) => {
      if (!currentUser?.id || !target.id) return;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: type === "video",
        });

        localStreamRef.current = stream;
        setLocalStream(stream);
        setPeerUser(target);
        setCallType(type);
        setCallStatus("calling");

        const pc = createPeerConnection(target.id, type);
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        await sendSignal({
          type: "offer",
          toUserId: target.id,
          callType: type,
          data: offer,
        });
      } catch (err) {
        console.error("Gagal mengakses mic/kamera:", err);
        cleanup();
      }
    },
    [cleanup, createPeerConnection, currentUser, sendSignal]
  );

  // 2. Terima panggilan masuk
  const acceptCall = useCallback(async () => {
    if (!peerUser?.id || !pendingOfferRef.current) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: callType === "video",
      });

      localStreamRef.current = stream;
      setLocalStream(stream);
      const pc = createPeerConnection(peerUser.id, callType);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      await pc.setRemoteDescription(
        new RTCSessionDescription(pendingOfferRef.current)
      );

      for (const candidate of pendingCandidatesRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      }
      pendingCandidatesRef.current = [];

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      await sendSignal({
        type: "answer",
        toUserId: peerUser.id,
        callType,
        data: answer,
      });

      setCallStatus("connected");
    } catch (err) {
      console.error("Gagal menerima panggilan:", err);
      cleanup();
    }
  }, [callType, cleanup, createPeerConnection, peerUser, sendSignal]);

  // 3. Akhiri / tolak panggilan
  const endCall = useCallback(async () => {
    if (peerUser?.id) {
      await sendSignal({
        type: callStatus === "incoming" ? "reject" : "end",
        toUserId: peerUser.id,
      });
    }
    cleanup();
  }, [callStatus, cleanup, peerUser, sendSignal]);

  // 4. Handler sinyal dari EventSource (SSE)
  const handleIncomingSignal = useCallback(
    async (payload: {
      signalType: string;
      fromUserId: string;
      fromUserName?: string;
      callType?: CallType;
      data?: unknown;
    }) => {
      const {
        signalType,
        fromUserId,
        fromUserName,
        callType: incomingType,
        data,
      } = payload;

      if (signalType === "offer") {
        setPeerUser({ id: fromUserId, name: fromUserName || "Pengguna" });
        setCallType(incomingType || "audio");
        pendingOfferRef.current = data as RTCSessionDescriptionInit;
        setCallStatus("incoming");
      } else if (signalType === "answer" && pcRef.current) {
        await pcRef.current.setRemoteDescription(
          new RTCSessionDescription(data as RTCSessionDescriptionInit)
        );
        for (const candidate of pendingCandidatesRef.current) {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate));
        }
        pendingCandidatesRef.current = [];
        setCallStatus("connected");
      } else if (signalType === "ice-candidate") {
        const candidate = data as RTCIceCandidateInit;
        if (pcRef.current && pcRef.current.remoteDescription) {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate));
        } else {
          pendingCandidatesRef.current.push(candidate);
        }
      } else if (signalType === "reject" || signalType === "end") {
        cleanup();
      }
    },
    [cleanup]
  );

  const toggleMute = () => {
    localStreamRef.current
      ?.getAudioTracks()
      .forEach((t) => (t.enabled = !t.enabled));
    setIsMuted((prev) => !prev);
  };

  const toggleCamera = () => {
    localStreamRef.current
      ?.getVideoTracks()
      .forEach((t) => (t.enabled = !t.enabled));
    setIsCameraOff((prev) => !prev);
  };

  return {
    callStatus,
    callType,
    peerUser,
    localStream,
    remoteStream,
    isMuted,
    isCameraOff,
    startCall,
    acceptCall,
    endCall,
    toggleMute,
    toggleCamera,
    handleIncomingSignal,
  };
}