"use client";

import { useCallback, useEffect, useState } from "react";

export type CallMediaType = "audio" | "video";

export interface RemotePeer {
  userId: string;
  userName: string;
  stream: MediaStream | null;
  isMuted?: boolean;
  isConnected?: boolean;
}

interface RoomSessionState {
  roomId: string | null;
  callType: CallMediaType;
  localStream: MediaStream | null;
  screenStream: MediaStream | null;
  pcs: Map<string, RTCPeerConnection>;
  pendingCandidates: Map<string, RTCIceCandidateInit[]>;
  makingOffer: Map<string, boolean>;
  ignoreOffer: Map<string, boolean>;
}

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ],
};

const globalForRoomCall = globalThis as typeof globalThis & {
  __roomCallSessions?: Map<string, RoomSessionState>;
};

function getSession(userKey: string): RoomSessionState {
  const store =
    globalForRoomCall.__roomCallSessions ??
    (globalForRoomCall.__roomCallSessions = new Map<string, RoomSessionState>());

  let session = store.get(userKey);
  if (!session) {
    session = {
      roomId: null,
      callType: "audio",
      localStream: null,
      screenStream: null,
      pcs: new Map<string, RTCPeerConnection>(),
      pendingCandidates: new Map<string, RTCIceCandidateInit[]>(),
      makingOffer: new Map<string, boolean>(),
      ignoreOffer: new Map<string, boolean>(),
    };
    store.set(userKey, session);
  } else {
    session.makingOffer ??= new Map<string, boolean>();
    session.ignoreOffer ??= new Map<string, boolean>();
  }
  return session;
}

export function useRoomCall(currentUser: { id: string; name: string } | null) {
  const userKey = currentUser?.id ?? "__guest__";

  const [roomId, setRoomId] = useState<string | null>(null);
  const [callType, setCallType] = useState<CallMediaType>("audio");
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [peersMap, setPeersMap] = useState<Record<string, RemotePeer>>({});
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);

  useEffect(() => {
    const session = getSession(userKey);
    if (session.roomId) {
      setRoomId(session.roomId);
      setCallType(session.callType);
      setLocalStream(session.screenStream ?? session.localStream);
      setIsScreenSharing(Boolean(session.screenStream));
    }
  }, [userKey]);

  const sendSignal = useCallback(
    async (payload: {
      signalType:
        | "join"
        | "leave"
        | "invite"
        | "offer"
        | "answer"
        | "ice-candidate"
        | "mute-state";
      targetRoomId: string;
      toUserId?: string;
      mediaType?: CallMediaType;
      data?: unknown;
    }) => {
      if (!currentUser?.id || !payload.targetRoomId) return;
      const session = getSession(currentUser.id);
      const response = await fetch("/api/call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          signalType: payload.signalType,
          fromUserId: currentUser.id,
          fromUserName: currentUser.name,
          toUserId: payload.toUserId ?? "",
          roomId: payload.targetRoomId,
          callType: payload.mediaType ?? session.callType,
          data: payload.data,
        }),
      });
      if (!response.ok) {
        const errorBody = await response.json().catch(() => null);
        console.error(
          "Gagal mengirim sinyal voice call:",
          response.status,
          errorBody
        );
      }
    },
    [currentUser]
  );

  const inviteUser = useCallback(
    async (targetUserId: string) => {
        const session = getSession(userKey);
        if (!currentUser?.id || !session.roomId || !targetUserId) return;
        if (targetUserId === currentUser.id) return;
        if (session.pcs.has(targetUserId)) return;

        await sendSignal({
        signalType: "invite",
        targetRoomId: session.roomId,
        toUserId: targetUserId,
        mediaType: session.callType,
        });
    },
    [currentUser, sendSignal, userKey]
    );

  const removePeer = useCallback(
    (peerId: string) => {
      const session = getSession(userKey);
      const pc = session.pcs.get(peerId);
      pc?.close();
      session.pcs.delete(peerId);
      session.pendingCandidates.delete(peerId);
      session.makingOffer?.delete(peerId);
      session.ignoreOffer?.delete(peerId);

      setPeersMap((prev) => {
        const next = { ...prev };
        delete next[peerId];
        return next;
      });
    },
    [userKey]
  );

  const stopScreenShareInternal = useCallback(
    async (session: RoomSessionState) => {
      if (!session.screenStream) return;
      session.screenStream.getTracks().forEach((t) => t.stop());
      session.screenStream = null;
      setIsScreenSharing(false);

      const cameraVideoTrack =
        session.localStream?.getVideoTracks()[0] ?? null;

      for (const pc of session.pcs.values()) {
        const videoSender = pc
          .getSenders()
          .find((s) => s.track?.kind === "video");
        if (videoSender) {
          await videoSender.replaceTrack(cameraVideoTrack);
        }
      }

      setLocalStream(session.localStream);
    },
    []
  );

  const leaveRoom = useCallback(async () => {
    const session = getSession(userKey);
    const activeRoom = session.roomId;

    if (activeRoom && currentUser?.id) {
      await sendSignal({
        signalType: "leave",
        targetRoomId: activeRoom,
      });
    }

    session.screenStream?.getTracks().forEach((t) => t.stop());
    session.screenStream = null;

    session.pcs.forEach((pc) => pc.close());
    session.pcs.clear();
    session.pendingCandidates.clear();
    session.makingOffer?.clear();
    session.ignoreOffer?.clear();

    session.localStream?.getTracks().forEach((t) => t.stop());
    session.localStream = null;
    session.roomId = null;

    setLocalStream(null);
    setRoomId(null);
    setPeersMap({});
    setIsMuted(false);
    setIsCameraOff(false);
    setIsScreenSharing(false);
  }, [currentUser, sendSignal, userKey]);

  useEffect(() => {
    if (!currentUser?.id || !roomId) return;

    const handleBeforeUnload = () => {
      const session = getSession(currentUser.id);
      if (!session.roomId) return;
      const body = JSON.stringify({
        signalType: "leave",
        fromUserId: currentUser.id,
        fromUserName: currentUser.name,
        toUserId: "",
        roomId: session.roomId,
        callType: session.callType,
      });
      navigator.sendBeacon(
        "/api/call",
        new Blob([body], { type: "application/json" })
      );
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [currentUser, roomId]);

  const getOrCreatePeerConnection = useCallback(
    (peerId: string, peerName: string, activeRoom: string) => {
      const session = getSession(userKey);
      const existing = session.pcs.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(ICE_SERVERS);

      if (session.localStream) {
        session.localStream.getTracks().forEach((track) => {
          pc.addTrack(track, session.localStream!);
        });
      }

      if (session.screenStream) {
        const screenTrack = session.screenStream.getVideoTracks()[0];
        if (screenTrack) {
          const videoSender = pc
            .getSenders()
            .find((s) => s.track?.kind === "video");
          if (videoSender) {
            void videoSender.replaceTrack(screenTrack);
          } else {
            pc.addTrack(screenTrack, session.screenStream);
          }
        }
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          void sendSignal({
            signalType: "ice-candidate",
            targetRoomId: activeRoom,
            toUserId: peerId,
            data: event.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (event) => {
        setPeersMap((prev) => {
          const prevPeer = prev[peerId];
          const nextStream = new MediaStream();

          prevPeer?.stream?.getTracks().forEach((t) => {
            if (t.readyState !== "ended" && t.id !== event.track.id) {
              nextStream.addTrack(t);
            }
          });

          if (event.streams[0]) {
            event.streams[0].getTracks().forEach((t) => {
              if (!nextStream.getTracks().some((item) => item.id === t.id)) {
                nextStream.addTrack(t);
              }
            });
          } else if (
            !nextStream.getTracks().some((item) => item.id === event.track.id)
          ) {
            nextStream.addTrack(event.track);
          }

          return {
            ...prev,
            [peerId]: {
              userId: peerId,
              userName: prevPeer?.userName || peerName,
              stream: nextStream,
              isMuted: prevPeer?.isMuted ?? false,
              isConnected:
                pc.connectionState === "connected" ||
                pc.iceConnectionState === "connected" ||
                pc.iceConnectionState === "completed" ||
                Boolean(prevPeer?.isConnected),
            },
          };
        });
      };

      const syncConnectionState = () => {
        if (["failed", "closed"].includes(pc.connectionState)) {
          removePeer(peerId);
          return;
        }
        const connected =
          pc.connectionState === "connected" ||
          pc.iceConnectionState === "connected" ||
          pc.iceConnectionState === "completed";

        setPeersMap((prev) => {
          const prevPeer = prev[peerId];
          if (!prevPeer || prevPeer.isConnected === connected) return prev;
          return {
            ...prev,
            [peerId]: {
              ...prevPeer,
              isConnected: connected,
            },
          };
        });
      };

      pc.onconnectionstatechange = syncConnectionState;
      pc.oniceconnectionstatechange = syncConnectionState;

      setPeersMap((prev) => ({
        ...prev,
        [peerId]: {
          userId: peerId,
          userName: prev[peerId]?.userName || peerName,
          stream: prev[peerId]?.stream ?? null,
          isMuted: prev[peerId]?.isMuted ?? false,
          isConnected: false,
        },
      }));

      session.pcs.set(peerId, pc);
      return pc;
    },
    [removePeer, sendSignal, userKey]
  );

  const flushCandidates = useCallback(
    async (peerId: string, pc: RTCPeerConnection) => {
      const session = getSession(userKey);
      const queue = session.pendingCandidates.get(peerId) ?? [];
      for (const c of queue) {
        await pc.addIceCandidate(new RTCIceCandidate(c));
      }
      session.pendingCandidates.delete(peerId);
    },
    [userKey]
  );

  const joinRoom = useCallback(
    async (targetRoomId: string, type: CallMediaType) => {
      if (!currentUser?.id || !targetRoomId) return;
      const session = getSession(currentUser.id);

      if (session.roomId === targetRoomId && session.localStream) {
        setRoomId(targetRoomId);
        setCallType(type);
        setLocalStream(session.screenStream ?? session.localStream);
        return;
      }

      if (session.roomId) {
        await leaveRoom();
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: type === "video",
        });
      } catch (err) {
        if (type === "audio") {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } else {
          throw err;
        }
      }

      session.localStream = stream;
      session.roomId = targetRoomId;
      session.callType = type;

      setLocalStream(stream);
      setRoomId(targetRoomId);
      setCallType(type);
      setIsMuted(false);
      setIsCameraOff(false);

      await sendSignal({
        signalType: "join",
        targetRoomId,
        mediaType: type,
      });
    },
    [currentUser, leaveRoom, sendSignal]
  );

  const handleIncomingSignal = useCallback(
    async (payload: {
      signalType: string;
      fromUserId: string;
      fromUserName?: string;
      toUserId?: string;
      roomId?: string;
      callType?: CallMediaType;
      data?: unknown;
    }) => {
      const session = getSession(userKey);
      const activeRoom = session.roomId;

      if (!activeRoom || !payload.roomId || payload.roomId !== activeRoom) {
        return;
      }
      if (
        payload.toUserId &&
        currentUser?.id &&
        payload.toUserId !== currentUser.id
      ) {
        return;
      }

      const { signalType, fromUserId, fromUserName, data } = payload;
      const peerLabel = fromUserName || "Pengguna";
      const isPolite = (currentUser?.id ?? "") > fromUserId;

      if (signalType === "join") {
        const pc = getOrCreatePeerConnection(fromUserId, peerLabel, activeRoom);
        try {
          session.makingOffer.set(fromUserId, true);
          const offer = await pc.createOffer();
          if (pc.signalingState !== "stable") return;
          await pc.setLocalDescription(offer);
          await sendSignal({
            signalType: "offer",
            targetRoomId: activeRoom,
            toUserId: fromUserId,
            data: offer,
          });
        } finally {
          session.makingOffer.set(fromUserId, false);
        }
      } else if (signalType === "offer") {
        const pc = getOrCreatePeerConnection(fromUserId, peerLabel, activeRoom);
        const offerDesc = data as RTCSessionDescriptionInit;
        const offerCollision =
          session.makingOffer.get(fromUserId) || pc.signalingState !== "stable";

        const shouldIgnore = !isPolite && offerCollision;
        session.ignoreOffer.set(fromUserId, shouldIgnore);
        if (shouldIgnore) return;

        await pc.setRemoteDescription(new RTCSessionDescription(offerDesc));
        await flushCandidates(fromUserId, pc);

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await sendSignal({
          signalType: "answer",
          targetRoomId: activeRoom,
          toUserId: fromUserId,
          data: answer,
        });
      } else if (signalType === "answer") {
        const pc = session.pcs.get(fromUserId);
        if (!pc) return;
        if (pc.signalingState !== "have-local-offer") return;
        await pc.setRemoteDescription(
          new RTCSessionDescription(data as RTCSessionDescriptionInit)
        );
        await flushCandidates(fromUserId, pc);
      } else if (signalType === "ice-candidate") {
        const candidate = data as RTCIceCandidateInit;
        const pc = session.pcs.get(fromUserId);
        if (
          pc &&
          pc.remoteDescription &&
          !session.ignoreOffer.get(fromUserId)
        ) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
          } catch (err) {
            if (!session.ignoreOffer.get(fromUserId)) {
              console.warn("Gagal menambahkan ICE candidate:", err);
            }
          }
        } else {
          const list = session.pendingCandidates.get(fromUserId) ?? [];
          list.push(candidate);
          session.pendingCandidates.set(fromUserId, list);
        }
      } else if (signalType === "mute-state") {
        const muted = Boolean((data as { isMuted?: boolean })?.isMuted);
        setPeersMap((prev) => {
          if (!prev[fromUserId]) return prev;
          return {
            ...prev,
            [fromUserId]: {
              ...prev[fromUserId],
              isMuted: muted,
            },
          };
        });
      } else if (signalType === "leave") {
        removePeer(fromUserId);
      }
    },
    [
      currentUser,
      flushCandidates,
      getOrCreatePeerConnection,
      removePeer,
      sendSignal,
      userKey,
    ]
  );

  const toggleMute = () => {
    const session = getSession(userKey);
    const nextMuted = !isMuted;
    session.localStream
      ?.getAudioTracks()
      .forEach((t) => (t.enabled = !nextMuted));
    setIsMuted(nextMuted);

    if (session.roomId) {
      void sendSignal({
        signalType: "mute-state",
        targetRoomId: session.roomId,
        data: { isMuted: nextMuted },
      });
    }
  };

  const toggleCamera = () => {
    const session = getSession(userKey);
    session.localStream
      ?.getVideoTracks()
      .forEach((t) => (t.enabled = !t.enabled));
    setIsCameraOff((prev) => !prev);
  };

  const toggleScreenShare = useCallback(async () => {
    const session = getSession(userKey);
    if (!session.roomId) return;

    if (session.screenStream) {
      await stopScreenShareInternal(session);
      return;
    }

    const displayStream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: false,
    });
    const screenTrack = displayStream.getVideoTracks()[0];
    if (!screenTrack) return;

    session.screenStream = displayStream;
    setIsScreenSharing(true);
    setLocalStream(displayStream);

    for (const [peerId, pc] of session.pcs.entries()) {
      const videoSender = pc
        .getSenders()
        .find((s) => s.track?.kind === "video");
      if (videoSender) {
        await videoSender.replaceTrack(screenTrack);
      } else {
        pc.addTrack(screenTrack, displayStream);
        if (pc.signalingState === "stable") {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          await sendSignal({
            signalType: "offer",
            targetRoomId: session.roomId,
            toUserId: peerId,
            data: offer,
          });
        }
      }
    }

    screenTrack.onended = () => {
      void stopScreenShareInternal(session);
    };
  }, [sendSignal, stopScreenShareInternal, userKey]);

  return {
    roomId,
    callType,
    localStream,
    peers: Object.values(peersMap),
    isMuted,
    isCameraOff,
    isScreenSharing,
    joinRoom,
    inviteUser,
    leaveRoom,
    toggleMute,
    toggleCamera,
    toggleScreenShare,
    handleIncomingSignal,
  };
}