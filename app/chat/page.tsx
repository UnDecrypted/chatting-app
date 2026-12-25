"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CloseLinear } from "@icons-d2/react";
import { useRouter } from "next/navigation";
import ChatSidebar from "@/components/chat/ChatSidebar";
import ChatMainArea, {
  type ExtendedChatMessage,
} from "@/components/chat/ChatMainArea";
import { ChannelModal, ServerModal } from "@/components/chat/ChatModals";
import ProfileSettingsModal from "@/components/chat/ProfileSettingsModal";
import ServerSettingsModal from "@/components/chat/ServerSettingsModal";
import UserProfilePopout from "@/components/chat/UserProfilePopout";
import { RoomCallModal } from "@/components/roomCallModal";
import { useRoomCall, type CallMediaType } from "@/hooks/useRoomCall";
import type { SafeUser } from "@/components/chat/types";
import type { ChatMessage, MessageAttachment } from "@/app/api/messages/route";
import type {
  ExtendedServer,
  ServerChannel,
} from "@/app/api/servers/settings/route";
import type { CallSignalPayload, CallSignalType, PresenceStatus } from "@/lib/chatEvents";
import { createSupabaseBrowserClient } from "@/lib/supabase-browser";

interface RoomInviteState {
  roomId: string;
  fromUserId: string;
  fromUserName: string;
  callType: CallMediaType;
  kind: "invite";
}

const CALL_SIGNAL_TYPES = new Set<CallSignalType>([
  "join",
  "leave",
  "invite",
  "offer",
  "answer",
  "ice-candidate",
  "mute-state",
  "reject",
  "end",
]);

function isCallSignalPayload(value: unknown): value is CallSignalPayload {
  if (!value || typeof value !== "object") return false;
  const payload = value as Record<string, unknown>;
  return (
    typeof payload.signalType === "string" &&
    CALL_SIGNAL_TYPES.has(payload.signalType as CallSignalType) &&
    typeof payload.fromUserId === "string" &&
    typeof payload.toUserId === "string" &&
    (payload.fromUserName === undefined ||
      typeof payload.fromUserName === "string") &&
    (payload.roomId === undefined || typeof payload.roomId === "string") &&
    (payload.callType === undefined ||
      payload.callType === "audio" ||
      payload.callType === "video")
  );
}

function getAccessibleChannels(
  server: ExtendedServer | null,
  userId: string
): ServerChannel[] {
  if (!server) return [];
  const isOwner = !server.ownerId || server.ownerId === userId;
  if (isOwner) return server.channels;

  const userRoleIds = server.memberRoles?.[userId] ?? [];
  return server.channels.filter((ch) => {
    const allowed = ch.allowedRoleIds ?? [];
    if (allowed.length === 0) return true;
    return allowed.some((rId) => userRoleIds.includes(rId));
  });
}

function getMessagePreviewText(msg: ChatMessage): string {
  return msg.text || (msg.attachment ? `Lampiran: ${msg.attachment.name}` : "");
}

async function updatePresence(userId: string, status: PresenceStatus) {
  const response = await fetch("/api/presence", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId, status }),
  });
  if (!response.ok) {
    throw new Error(`Presence update failed (${response.status}).`);
  }
}

export default function ChatPage() {
  const router = useRouter();
  const [user, setUser] = useState<SafeUser | null>(null);
  const [otherUsers, setOtherUsers] = useState<SafeUser[]>([]);
  const [servers, setServers] = useState<ExtendedServer[]>([]);
  const [searchQuery, setSearchQuery] = useState("");

  const [activeNav, setActiveNav] = useState<"dm" | string>("dm");
  const [activeDmUserId, setActiveDmUserId] = useState<string | null>(null);
  const [activeChannelId, setActiveChannelId] = useState<string>("");

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [messageInput, setMessageInput] = useState("");
  const [sending, setSending] = useState(false);
  const [roomMessages, setRoomMessages] = useState<ExtendedChatMessage[]>([]);
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
  const [userStatuses, setUserStatuses] = useState<
    Record<string, PresenceStatus>
  >({});
  const [actionError, setActionError] = useState<string | null>(null);
  const [roomInvite, setRoomInvite] = useState<RoomInviteState | null>(null);
  const [callRejectedNotice, setCallRejectedNotice] = useState<string | null>(
    null
  );

  const [pendingAttachment, setPendingAttachment] =
    useState<MessageAttachment | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);

  const [replyingTo, setReplyingTo] = useState<ExtendedChatMessage | null>(
    null
  );
  const [forwardingMessage, setForwardingMessage] =
    useState<ExtendedChatMessage | null>(null);
  const [forwardSearch, setForwardSearch] = useState("");
  const [forwardingBusy, setForwardingBusy] = useState(false);
  const streamConnectedRef = useRef(false);

  const ringtoneIntervalRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [channelModalOpen, setChannelModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [serverSettingsOpen, setServerSettingsOpen] = useState(false);
  const [profilePopout, setProfilePopout] = useState<{
    user: SafeUser;
    rect: DOMRect;
  } | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const roomCall = useRoomCall(
    user ? { id: user.id, name: user.name } : null
  );
  const handleIncomingSignalRef = useRef(roomCall.handleIncomingSignal);

  useEffect(() => {
    handleIncomingSignalRef.current = roomCall.handleIncomingSignal;
  }, [roomCall.handleIncomingSignal]);

  const stopRingtone = useCallback(() => {
    if (ringtoneIntervalRef.current !== null) {
      window.clearInterval(ringtoneIntervalRef.current);
      ringtoneIntervalRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  const playTonePattern = useCallback(
    (notes: Array<{ freq: number; offset: number; duration: number }>) => {
      if (typeof window === "undefined") return;
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioContextCtor) return;

      const ctx = audioCtxRef.current ?? new AudioContextCtor();
      audioCtxRef.current = ctx;
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => {});
      }

      const now = ctx.currentTime;
      for (const note of notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(note.freq, now + note.offset);
        gain.gain.setValueAtTime(0.0001, now + note.offset);
        gain.gain.exponentialRampToValueAtTime(0.08, now + note.offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(
          0.0001,
          now + note.offset + note.duration
        );
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + note.offset);
        osc.stop(now + note.offset + note.duration + 0.02);
      }
    },
    []
  );

  const playRingBurst = useCallback(() => {
    playTonePattern([
      { freq: 784, offset: 0, duration: 0.18 },
      { freq: 987.77, offset: 0.22, duration: 0.25 },
    ]);
  }, [playTonePattern]);

  const playRejectSound = useCallback(() => {
    playTonePattern([
      { freq: 440, offset: 0, duration: 0.16 },
      { freq: 349.23, offset: 0.19, duration: 0.24 },
    ]);
  }, [playTonePattern]);

  useEffect(() => {
    const isRinging =
      Boolean(roomInvite) &&
      roomInvite?.kind === "invite" &&
      roomCall.roomId !== roomInvite?.roomId;

    if (!isRinging) {
      stopRingtone();
      return;
    }

    playRingBurst();
    ringtoneIntervalRef.current = window.setInterval(() => {
      playRingBurst();
    }, 1800);

    return () => {
      stopRingtone();
    };
  }, [roomInvite, roomCall.roomId, playRingBurst, stopRingtone]);

  useEffect(() => {
    const saved = localStorage.getItem("user");
    if (!saved) {
      router.replace("/");
      return;
    }
    let parsedUser: Partial<SafeUser>;
    try {
      parsedUser = JSON.parse(saved);
    } catch {
      localStorage.removeItem("user");
      router.replace("/");
      return;
    }
    if (
      typeof parsedUser.id !== "string" ||
      typeof parsedUser.name !== "string" ||
      typeof parsedUser.email !== "string"
    ) {
      localStorage.removeItem("user");
      router.replace("/");
      return;
    }
    const currentUser = parsedUser as SafeUser;
    queueMicrotask(() => setUser(currentUser));

    fetch(`/api/users?currentUserId=${encodeURIComponent(currentUser.id)}`)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load users (${res.status}).`);
        return res.json();
      })
      .then((data) => {
        const list = data.users as SafeUser[];
        setOtherUsers(list);
        if (list.length > 0) setActiveDmUserId(list[0].id);
      })
      .catch((error: unknown) => {
        console.error("Failed to load users:", error);
        setActionError("Daftar pengguna gagal dimuat.");
        setOtherUsers([]);
      });

    fetch(`/api/servers?userId=${encodeURIComponent(currentUser.id)}`)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load servers (${res.status}).`);
        return res.json();
      })
      .then((data) => {
        const srvList = data.servers as ExtendedServer[];
        setServers(srvList);
        if (srvList.length > 0) {
          const accessible = getAccessibleChannels(srvList[0], currentUser.id);
          if (accessible.length > 0) {
            setActiveChannelId(accessible[0].id);
          }
        }
      })
      .catch((error: unknown) => {
        console.error("Failed to load servers:", error);
        setActionError("Daftar server gagal dimuat.");
        setServers([]);
      });
  }, [router]);

  const isDmMode = activeNav === "dm";
  const currentServer =
    servers.find((s) => s.id === activeNav) ?? servers[0] ?? null;

  const accessibleChannels = useMemo(
    () => (user ? getAccessibleChannels(currentServer, user.id) : []),
    [currentServer, user]
  );

  const currentChannel =
    accessibleChannels.find((c) => c.id === activeChannelId) ??
    accessibleChannels[0] ??
    null;

  const currentDmUser =
    otherUsers.find((u) => u.id === activeDmUserId) ?? null;

  const activeRoomId = !user
    ? null
    : isDmMode
      ? currentDmUser
        ? `dm_${[user.id, currentDmUser.id].sort().join("_")}`
        : null
      : currentChannel?.id ?? null;

  const canDeleteMessages = useMemo(() => {
    if (isDmMode || !currentServer || !user) return false;
    const isOwner =
      !currentServer.ownerId || currentServer.ownerId === user.id;
    if (isOwner) return true;
    const roleIds = currentServer.memberRoles?.[user.id] ?? [];
    return (currentServer.roles ?? []).some(
      (r) => roleIds.includes(r.id) && r.permissions.deleteMessages
    );
  }, [isDmMode, currentServer, user]);

  const canSendInCurrentRoom = useMemo(() => {
    if (isDmMode || !currentServer || !user) return true;
    if (!currentServer.ownerId || currentServer.ownerId === user.id) return true;
    const roleIds = currentServer.memberRoles?.[user.id] ?? [];
    if (roleIds.length === 0) return true;
    return (currentServer.roles ?? []).some(
      (role) => roleIds.includes(role.id) && role.permissions.sendMessages
    );
  }, [isDmMode, currentServer, user]);

  const hasActivePopout = Boolean(
    profilePopout ||
      forwardingMessage ||
      serverModalOpen ||
      channelModalOpen ||
      profileModalOpen ||
      serverSettingsOpen ||
      roomCall.roomId !== null ||
      roomInvite?.kind === "invite"
  );

  const clearUnreadForRoom = useCallback((roomId: string | null) => {
    if (!roomId) return;
    setUnreadCounts((prev) => {
      if (!prev[roomId]) return prev;
      const next = { ...prev };
      delete next[roomId];
      return next;
    });
  }, []);

  const bumpDmUserToTop = useCallback(
    (targetUserId: string, text: string, createdAt: string) => {
      setOtherUsers((prev) => {
        if (!prev.some((u) => u.id === targetUserId)) return prev;
        const updated = prev.map((u) =>
          u.id === targetUserId
            ? { ...u, lastMessageAt: createdAt, lastMessage: text }
            : u
        );
        return updated.sort((a, b) => {
          if (!a.lastMessageAt && !b.lastMessageAt)
            return a.name.localeCompare(b.name);
          if (!a.lastMessageAt) return 1;
          if (!b.lastMessageAt) return -1;
          return (
            new Date(b.lastMessageAt).getTime() -
            new Date(a.lastMessageAt).getTime()
          );
        });
      });
    },
    []
  );

  useEffect(() => {
    if (!user) return;

    const syncVisibility = () => {
      const nextStatus: "online" | "away" = document.hidden
        ? "away"
        : "online";
      if (!streamConnectedRef.current) return;
      setUserStatuses((prev) => ({
        ...prev,
        [user.id]: nextStatus,
      }));
      updatePresence(user.id, nextStatus).catch((error: unknown) => {
        console.error("Presence update failed:", error);
      });
    };

    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);
    return () => {
      document.removeEventListener("visibilitychange", syncVisibility);
    };
  }, [user]);

  useEffect(() => {
    if (!user) return;

    let active = true;
    let initialMessagesLoaded = !activeRoomId;
    const bufferedRoomEvents: (
      | { type: "new_message"; message: ChatMessage }
      | { type: "delete_message"; messageId: string }
    )[] = [];
    const applyBufferedEvents = (messages: ChatMessage[]) => {
      for (const buffered of bufferedRoomEvents) {
        if (buffered.type === "new_message") {
          if (!messages.some((message) => message.id === buffered.message.id)) {
            messages.push(buffered.message);
          }
        } else {
          messages = messages.filter(
            (message) => message.id !== buffered.messageId
          );
        }
      }
      bufferedRoomEvents.length = 0;
      return messages;
    };

    if (activeRoomId && currentChannel?.type !== "voice") {
      fetch(`/api/messages?roomId=${encodeURIComponent(activeRoomId)}`)
        .then((res) => {
          if (!res.ok) throw new Error(`Failed to load messages (${res.status}).`);
          return res.json();
        })
        .then((data) => {
          if (!active) return;
          const messages = Array.isArray(data.messages) ? data.messages : [];
          initialMessagesLoaded = true;
          setRoomMessages(applyBufferedEvents(messages));
        })
        .catch((error: unknown) => {
          if (!active) return;
          console.error("Failed to load messages:", error);
          initialMessagesLoaded = true;
          setRoomMessages(applyBufferedEvents([]));
          setActionError("Pesan gagal dimuat.");
        });
    }

    const params = new URLSearchParams({ userId: user.id });
    if (activeRoomId && currentChannel?.type !== "voice") {
      params.set("roomId", activeRoomId);
    }

    const eventSource = new EventSource(
      `/api/messages/stream?${params.toString()}`
    );

    eventSource.onmessage = (event) => {
      let payload: {
        type?: string;
        message?: ChatMessage;
        messageId?: string;
        roomId?: string;
        senderId?: string;
        statuses?: Record<string, PresenceStatus>;
        userId?: string;
        status?: PresenceStatus;
      };
      try {
        payload = JSON.parse(event.data);
      } catch (error) {
        console.error("Invalid chat stream event:", error);
        return;
      }

      if (payload.type === "presence_snapshot" && payload.statuses) {
        const selfStatus: "online" | "away" = document.hidden
          ? "away"
          : "online";
        setUserStatuses({
          ...payload.statuses,
          [user.id]: selfStatus,
        });
        return;
      }

      if (payload.type === "presence_update" && payload.userId && payload.status) {
        const targetId = payload.userId;
        const nextStatus = payload.status;
        setUserStatuses((prev) => {
          const next = { ...prev };
          if (nextStatus === "offline") {
            delete next[targetId];
          } else if (nextStatus === "online" || nextStatus === "away") {
            next[targetId] = nextStatus;
          }
          return next;
        });
        return;
      }

      if (payload.messageId && payload.roomId === activeRoomId) {
        if (!initialMessagesLoaded) {
          bufferedRoomEvents.push({
            type: "delete_message",
            messageId: payload.messageId,
          });
          return;
        }
        setRoomMessages((prev) =>
          prev.filter((m) => m.id !== payload.messageId)
        );
        return;
      }

      if (payload.messageId && payload.roomId) {
        const targetRoomId = payload.roomId;
        if (payload.senderId && payload.senderId !== user.id) {
          setUnreadCounts((prev) => {
            const count = prev[targetRoomId] ?? 0;
            if (count === 0) return prev;
            const next = { ...prev };
            if (count === 1) delete next[targetRoomId];
            else next[targetRoomId] = count - 1;
            return next;
          });
        }
        return;
      }

      if (!payload.message || !payload.roomId) return;

      if (payload.roomId === activeRoomId) {
        if (!initialMessagesLoaded) {
          bufferedRoomEvents.push({
            type: "new_message",
            message: payload.message,
          });
        } else {
          setRoomMessages((prev) => {
            if (prev.some((m) => m.id === payload.message!.id)) return prev;
            return [...prev, payload.message!];
          });
        }
      } else if (payload.message.senderId !== user.id) {
        const targetRoomId = payload.roomId;
        setUnreadCounts((prev) => ({
          ...prev,
          [targetRoomId]: (prev[targetRoomId] ?? 0) + 1,
        }));
      }

      if (payload.roomId.startsWith("dm_")) {
        const ids = payload.roomId.replace("dm_", "").split("_");
        if (ids.includes(user.id)) {
          const partnerId = ids.find((id) => id !== user.id);
          if (partnerId) {
            bumpDmUserToTop(
              partnerId,
              getMessagePreviewText(payload.message),
              payload.message.createdAt
            );
          }
        }
      }
    };

    eventSource.onopen = () => {
      streamConnectedRef.current = true;
      const status: "online" | "away" = document.hidden ? "away" : "online";
      setUserStatuses((prev) => ({ ...prev, [user.id]: status }));
      updatePresence(user.id, status).catch((error: unknown) => {
        console.error("Presence update failed:", error);
      });
    };

    eventSource.onerror = () => {
      streamConnectedRef.current = false;
      setUserStatuses((prev) => {
        const next = { ...prev };
        delete next[user.id];
        return next;
      });
    };

    return () => {
      active = false;
      streamConnectedRef.current = false;
      eventSource.close();
    };
  }, [
    activeRoomId,
    currentChannel?.type,
    user,
    bumpDmUserToTop,
  ]);

  useEffect(() => {
    if (!user) return;

    let active = true;
    let cleanupChannels: (() => void) | null = null;
    let supabase: ReturnType<typeof createSupabaseBrowserClient>;
    try {
      supabase = createSupabaseBrowserClient();
    } catch (error) {
      console.error("Supabase Realtime client is not configured:", error);
      const notification = window.setTimeout(() => {
        if (active) {
          setActionError(
            "Realtime panggilan belum dikonfigurasi untuk browser."
          );
        }
      }, 0);
      return () => {
        active = false;
        window.clearTimeout(notification);
      };
    }

    const handleCallSignal = (value: unknown) => {
      if (!active || !isCallSignalPayload(value) || value.fromUserId === user.id) {
        return;
      }

      if (value.signalType === "reject" && value.toUserId === user.id) {
        const message = `${value.fromUserName || "Pengguna"} menolak panggilan.`;
        setActionError(message);
        setCallRejectedNotice(message);
        playRejectSound();
        window.setTimeout(() => {
          setCallRejectedNotice((previous) =>
            previous === message ? null : previous
          );
        }, 4000);
        return;
      }

      if (
        value.signalType === "invite" &&
        value.toUserId === user.id &&
        value.roomId &&
        roomCall.roomId !== value.roomId
      ) {
        setRoomInvite({
          roomId: value.roomId,
          fromUserId: value.fromUserId,
          fromUserName: value.fromUserName || "Pengguna",
          callType: value.callType === "video" ? "video" : "audio",
          kind: "invite",
        });
      }

      void handleIncomingSignalRef.current(value);
    };

    const subscribeToCallChannels = async () => {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      if (!data.session) {
        throw new Error("Browser Supabase session is missing. Sign in again.");
      }

      await supabase.realtime.setAuth(data.session.access_token);
      if (!active) return;

      const topics = new Set([`call-user:${user.id}`]);
      if (roomCall.roomId) topics.add(`call-room:${roomCall.roomId}`);
      const topicList = [...topics];

      const channels = topicList.map((topic) =>
        supabase
          .channel(topic, { config: { private: true } })
          .on("broadcast", { event: "signal" }, ({ payload }) => {
            handleCallSignal(payload);
          })
      );

      cleanupChannels = () => {
        channels.forEach((channel) => {
          void supabase.removeChannel(channel);
        });
      };

      channels.forEach((channel, index) => {
        channel.subscribe((status, subscribeError) => {
          if (
            active &&
            (status === "CHANNEL_ERROR" || status === "TIMED_OUT")
          ) {
            console.error(
              `Supabase call channel failed (${topicList[index]}):`,
              subscribeError
            );
            const details =
              subscribeError instanceof Error
                ? subscribeError.message
                : String(subscribeError ?? status);
            setActionError(`Realtime panggilan gagal tersambung: ${details}`);
          }
        });
      });
    };

    void subscribeToCallChannels().catch((error: unknown) => {
      console.error("Supabase call channel initialization failed:", error);
      if (active) {
        setActionError(
          error instanceof Error
            ? `Realtime panggilan gagal disiapkan: ${error.message}`
            : "Realtime panggilan gagal disiapkan."
        );
      }
    });

    return () => {
      active = false;
      cleanupChannels?.();
    };
  }, [user, roomCall.roomId, playRejectSound]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return otherUsers;
    return otherUsers.filter(
      (u) =>
        u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
    );
  }, [otherUsers, searchQuery]);

  const discardPendingAttachment = useCallback(async () => {
    if (!pendingAttachment) return;
    const attachment = pendingAttachment;
    setPendingAttachment(null);
    setActionError(null);

    try {
      const response = await fetch(
        `/api/upload?url=${encodeURIComponent(attachment.url)}`,
        { method: "DELETE" }
      );
      if (!response.ok) {
        throw new Error("Gagal membersihkan lampiran sementara.");
      }
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Gagal membersihkan lampiran."
      );
    }
  }, [pendingAttachment]);

  if (!user) return null;

  const handleSelectServer = (server: ExtendedServer) => {
    const activeVoiceChannel = servers.some((item) =>
      item.channels.some(
        (channel) =>
          channel.type === "voice" && channel.id === roomCall.roomId
      )
    );
    if (activeVoiceChannel) void roomCall.leaveRoom();
    void discardPendingAttachment();
    setReplyingTo(null);
    setRoomMessages([]);
    setActiveNav(server.id);
    const accessible = getAccessibleChannels(server, user.id);
    const nextChannelId = accessible[0]?.id ?? "";
    setActiveChannelId(nextChannelId);
    setUnreadCounts((prev) => {
      const next = { ...prev };
      for (const channel of accessible) delete next[channel.id];
      return next;
    });
  };

  const handleSelectDmUser = (targetUserId: string) => {
    void discardPendingAttachment();
    setReplyingTo(null);
    setRoomMessages([]);
    setActiveDmUserId(targetUserId);
    const dmRoomId = `dm_${[user.id, targetUserId].sort().join("_")}`;
    clearUnreadForRoom(dmRoomId);
  };

  const handleSelectChannel = (channelId: string) => {
    void discardPendingAttachment();
    setReplyingTo(null);
    setRoomMessages([]);
    setActiveChannelId(channelId);
    clearUnreadForRoom(channelId);

    const channel = currentServer?.channels.find((item) => item.id === channelId);
    if (channel?.type === "voice") {
      roomCall.joinRoom(channel.id, "audio").catch((error: unknown) => {
        console.error("Gagal masuk voice channel:", error);
        setActionError("Tidak dapat mengakses mikrofon untuk voice channel.");
      });
      return;
    }

    const activeVoiceChannel = servers.some((server) =>
      server.channels.some(
        (item) => item.type === "voice" && item.id === roomCall.roomId
      )
    );
    if (activeVoiceChannel) void roomCall.leaveRoom();
  };

  const handleUpdateServer = (updatedServer: ExtendedServer) => {
    setServers((prev) =>
      prev.map((s) => (s.id === updatedServer.id ? updatedServer : s))
    );
    const accessible = getAccessibleChannels(updatedServer, user.id);
    if (!accessible.some((c) => c.id === activeChannelId)) {
      const nextChannelId = accessible[0]?.id ?? "";
      void discardPendingAttachment();
      setReplyingTo(null);
      setRoomMessages([]);
      setActiveChannelId(nextChannelId);
      clearUnreadForRoom(nextChannelId);
    }
  };

  const handleSelectFile = async (file: File) => {
    if (!activeRoomId) return;
    setUploadingFile(true);
    setActionError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.message || "Gagal mengunggah lampiran.");
      }
      const uploaded: MessageAttachment = await res.json();
      await discardPendingAttachment();
      setPendingAttachment(uploaded);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Gagal mengunggah lampiran."
      );
    } finally {
      setUploadingFile(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!messageInput.trim() && !pendingAttachment) || !activeRoomId || sending)
      return;

    setSending(true);
    setActionError(null);
    const textToSend = messageInput.trim();
    const attachmentPayload = pendingAttachment;
    const replyPayload = replyingTo
      ? {
          id: replyingTo.id,
          sender: replyingTo.sender,
          text:
            replyingTo.text ||
            (replyingTo.attachment
              ? `Lampiran: ${replyingTo.attachment.name}`
              : ""),
        }
      : null;

    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: activeRoomId,
          senderId: user.id,
          sender: user.name,
          role: user.role,
          text: textToSend,
          replyTo: replyPayload,
          attachment: attachmentPayload,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.message || "Gagal mengirim pesan.");
      }
      const data = await res.json();
      const savedMsg: ExtendedChatMessage = {
        ...data.message,
        replyTo: data.message?.replyTo ?? replyPayload,
        attachment: data.message?.attachment ?? attachmentPayload,
      };

      setRoomMessages((prev) => {
        if (prev.some((m) => m.id === savedMsg.id)) return prev;
        return [...prev, savedMsg];
      });

      if (isDmMode && currentDmUser) {
        bumpDmUserToTop(
          currentDmUser.id,
          getMessagePreviewText(savedMsg),
          savedMsg.createdAt
        );
      }
      setMessageInput("");
      setPendingAttachment(null);
      setReplyingTo(null);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Gagal mengirim pesan."
      );
    } finally {
      setSending(false);
    }
  };

  const handleDeleteMessage = async (msgId: string) => {
    if (!activeRoomId) return;

    setActionError(null);
    try {
      const res = await fetch(
        `/api/messages?roomId=${encodeURIComponent(activeRoomId)}&messageId=${encodeURIComponent(msgId)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.message || "Gagal menghapus pesan.");
      }
      setRoomMessages((prev) => prev.filter((m) => m.id !== msgId));
      if (replyingTo?.id === msgId) {
        setReplyingTo(null);
      }
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Gagal menghapus pesan."
      );
    }
  };

  const handleConfirmForward = async (targetRoomId: string) => {
    if (!forwardingMessage || forwardingBusy) return;

    setForwardingBusy(true);
    setActionError(null);
    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: targetRoomId,
          senderId: user.id,
          sender: user.name,
          role: user.role,
          text: forwardingMessage.text,
          forwardedFrom: forwardingMessage.sender,
          attachment: forwardingMessage.attachment ?? null,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.message || "Gagal meneruskan pesan.");
      }
      const data = await res.json();
      const savedMsg: ExtendedChatMessage = {
        ...data.message,
        forwardedFrom:
          data.message?.forwardedFrom ?? forwardingMessage.sender,
        attachment:
          data.message?.attachment ?? forwardingMessage.attachment ?? null,
      };

      if (targetRoomId === activeRoomId) {
        setRoomMessages((prev) =>
          prev.some((m) => m.id === savedMsg.id) ? prev : [...prev, savedMsg]
        );
      }

      if (targetRoomId.startsWith("dm_")) {
        const ids = targetRoomId.replace("dm_", "").split("_");
        if (ids.includes(user.id)) {
          const partnerId = ids.find((id) => id !== user.id);
          if (partnerId) {
            bumpDmUserToTop(
              partnerId,
              getMessagePreviewText(savedMsg),
              savedMsg.createdAt ?? new Date().toISOString()
            );
          }
        }
      }

      setForwardingMessage(null);
      setForwardSearch("");
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Gagal meneruskan pesan."
      );
    } finally {
      setForwardingBusy(false);
    }
  };

  const handleCopyInvite = () => {
    if (!currentServer) return;
    navigator.clipboard.writeText(currentServer.inviteCode);
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2000);
  };

  const handleLogout = async () => {
    stopRingtone();
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Gagal keluar dari akun.");
      localStorage.removeItem("user");
      router.replace("/");
    } catch (error) {
      console.error("Logout failed:", error);
      setActionError("Gagal keluar dari akun. Coba lagi.");
    }
  };

  const handleSelectDm = () => {
    const activeVoiceChannel = servers.some((item) =>
      item.channels.some(
        (channel) =>
          channel.type === "voice" && channel.id === roomCall.roomId
      )
    );
    if (activeVoiceChannel) void roomCall.leaveRoom();
    void discardPendingAttachment();
    setReplyingTo(null);
    setRoomMessages([]);
    setActiveNav("dm");
    if (activeDmUserId) {
      clearUnreadForRoom(`dm_${[user.id, activeDmUserId].sort().join("_")}`);
    }
  };

  const focusRoomView = (targetRoomId: string) => {
    if (targetRoomId.startsWith("dm_")) {
      const parts = targetRoomId.replace("dm_", "").split("_");
      const partnerId = parts.find((id) => id !== user.id);
      if (partnerId) {
        setActiveNav("dm");
        setActiveDmUserId(partnerId);
        clearUnreadForRoom(targetRoomId);
      }
      return;
    }

    for (const srv of servers) {
      const accessible = getAccessibleChannels(srv, user.id);
      const matchedChannel = accessible.find((ch) => ch.id === targetRoomId);
      if (matchedChannel) {
        setActiveNav(srv.id);
        setActiveChannelId(matchedChannel.id);
        clearUnreadForRoom(targetRoomId);
        return;
      }
    }
  };

  const handleStartCallFromHeader = (type: CallMediaType) => {
    const targetRoom = activeRoomId;
    if (!targetRoom) return;

    const dmPartnerId = isDmMode && currentDmUser ? currentDmUser.id : null;
    setRoomInvite(null);
    setCallRejectedNotice(null);
    setActionError(null);

    roomCall
      .joinRoom(targetRoom, type)
      .then(() => {
        if (dmPartnerId) {
          return roomCall.inviteUser(dmPartnerId);
        }
      })
      .catch((err: unknown) => {
        console.error("Gagal memulai panggilan room:", err);
        setActionError("Gagal mengakses mikrofon/kamera untuk panggilan.");
      });
  };

  const handleAcceptRoomInvite = () => {
    if (!roomInvite) return;
    stopRingtone();
    const { roomId: targetRoomId, callType: inviteMediaType } = roomInvite;
    setRoomInvite(null);
    focusRoomView(targetRoomId);
    roomCall.joinRoom(targetRoomId, inviteMediaType).catch((err: unknown) => {
      console.error("Gagal join room call:", err);
      setActionError("Gagal mengakses mikrofon/kamera untuk room.");
    });
  };

  const handleRejectRoomInvite = () => {
    if (!roomInvite) return;
    stopRingtone();
    const target = roomInvite;
    setRoomInvite(null);

    void fetch("/api/call", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        signalType: "reject",
        fromUserId: user.id,
        fromUserName: user.name,
        toUserId: target.fromUserId,
        roomId: target.roomId,
        callType: target.callType,
      }),
    });
  };

  const forwardQuery = forwardSearch.trim().toLowerCase();

  return (
    <div className="flex h-dvh overflow-hidden bg-zinc-950 font-sans text-zinc-100">
      {callRejectedNotice && (
        <div className="fixed top-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-rose-500/40 bg-zinc-900/95 px-5 py-2.5 text-xs font-semibold text-rose-200 shadow-2xl backdrop-blur-md">
          <span className="inline-block h-2 w-2 rounded-full bg-rose-500" />
          <span>{callRejectedNotice}</span>
        </div>
      )}

      <ChatSidebar
        user={user}
        allUsers={[user, ...otherUsers]}
        filteredUsers={filteredUsers}
        servers={servers}
        activeNav={activeNav}
        activeDmUserId={activeDmUserId}
        activeChannelId={currentChannel?.id ?? ""}
        searchQuery={searchQuery}
        mobileMenuOpen={mobileMenuOpen}
        copiedInvite={copiedInvite}
        unreadCounts={unreadCounts}
        userStatuses={userStatuses}
        onSearchChange={setSearchQuery}
        onCloseMobileMenu={() => setMobileMenuOpen(false)}
        onSelectDm={handleSelectDm}
        onSelectServer={handleSelectServer}
        onSelectDmUser={handleSelectDmUser}
        onSelectChannel={handleSelectChannel}
        onOpenServerModal={() => setServerModalOpen(true)}
        onOpenChannelModal={() => setChannelModalOpen(true)}
        onOpenProfileModal={() => setProfileModalOpen(true)}
        onOpenServerSettings={() => setServerSettingsOpen(true)}
        onUpdateServer={handleUpdateServer}
        onCopyInvite={handleCopyInvite}
        onLogout={handleLogout}
      />

      <ChatMainArea
        isDmMode={isDmMode}
        currentDmUser={currentDmUser}
        currentChannel={currentChannel}
        isVoiceChannel={currentChannel?.type === "voice"}
        activeRoomId={activeRoomId}
        messages={roomMessages}
        messageInput={messageInput}
        sending={sending}
        uploadingFile={uploadingFile}
        pendingAttachment={pendingAttachment}
        actionError={actionError}
        onSelectFile={handleSelectFile}
        onClearAttachment={() => void discardPendingAttachment()}
        users={[user, ...otherUsers]}
        currentUserId={user.id}
        canDeleteMessages={canDeleteMessages}
        canSendMessages={canSendInCurrentRoom}
        isProfilePopoutOpen={Boolean(profilePopout)}
        isAnyPopoutActive={hasActivePopout}
        replyingTo={replyingTo}
        onCancelReply={() => setReplyingTo(null)}
        onOpenMobileMenu={() => setMobileMenuOpen(true)}
        onMessageInputChange={setMessageInput}
        onSendMessage={handleSendMessage}
        onSelectUserProfile={(target, rect) => {
          if (profilePopout) return;
          setForwardingMessage(null);
          setProfilePopout({ user: target, rect });
        }}
        onReplyMessage={(msg) => setReplyingTo(msg)}
        onForwardMessage={(msg) => {
          setForwardingMessage(msg);
          setForwardSearch("");
        }}
        onDeleteMessage={handleDeleteMessage}
        onStartVoiceCall={() => handleStartCallFromHeader("audio")}
        onStartVideoCall={() => handleStartCallFromHeader("video")}
        isCalling={roomCall.roomId === activeRoomId}
      />

      <UserProfilePopout
        targetUser={profilePopout?.user ?? null}
        presenceStatus={
          profilePopout?.user
            ? userStatuses[profilePopout.user.id] ?? "offline"
            : "offline"
        }
        currentUserId={user.id}
        currentUserName={user.name}
        currentUserRole={user.role}
        anchorRect={profilePopout?.rect ?? null}
        isOwner={
          !isDmMode &&
          Boolean(
            currentServer?.ownerId &&
              profilePopout?.user.id === currentServer.ownerId
          )
        }
        serverName={!isDmMode ? currentServer?.name : undefined}
        serverRoles={
          !isDmMode && profilePopout && currentServer
            ? (currentServer.roles ?? []).filter((r) =>
                (
                  currentServer.memberRoles?.[profilePopout.user.id] ?? []
                ).includes(r.id)
              )
            : []
        }
        onClose={() => setProfilePopout(null)}
        onStartDm={(targetId) => {
          setActiveNav("dm");
          handleSelectDmUser(targetId);
        }}
        onDmSent={(targetUserId, text, createdAt) => {
          bumpDmUserToTop(targetUserId, text, createdAt);
        }}
      />

      {forwardingMessage && (
        <div
          onClick={() => setForwardingMessage(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 p-4 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Forward Pesan</h3>
              <button
                type="button"
                onClick={() => setForwardingMessage(null)}
                aria-label="Tutup forward pesan"
                className="rounded p-1 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <CloseLinear size={15} />
              </button>
            </div>

            <div className="mb-3 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-300">
              <span className="font-semibold text-zinc-400">
                @{forwardingMessage.sender}:{" "}
              </span>
              <span className="line-clamp-2">
                {getMessagePreviewText(forwardingMessage)}
              </span>
            </div>

            <input
              type="text"
              value={forwardSearch}
              onChange={(e) => setForwardSearch(e.target.value)}
              placeholder="Cari DM atau channel..."
              className="mb-2.5 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 focus:border-zinc-600 focus:outline-none"
            />

            <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
              <div>
                <p className="mb-1 px-1 text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
                  Direct Messages
                </p>
                {otherUsers
                  .filter((u) => u.name.toLowerCase().includes(forwardQuery))
                  .map((u) => {
                    const dmRoomId = `dm_${[user.id, u.id].sort().join("_")}`;
                    return (
                      <button
                        key={u.id}
                        type="button"
                        disabled={forwardingBusy}
                        onClick={() => handleConfirmForward(dmRoomId)}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-zinc-200 transition hover:bg-zinc-800"
                      >
                        <span className="truncate font-medium">@{u.name}</span>
                        <span className="text-[10px] text-indigo-400">
                          Kirim
                        </span>
                      </button>
                    );
                  })}
              </div>

              <div>
                <p className="mb-1 px-1 text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
                  Server Channels
                </p>
                {servers.flatMap((srv) =>
                  getAccessibleChannels(srv, user.id)
                    .filter((ch) =>
                      `${srv.name} ${ch.name}`
                        .toLowerCase()
                        .includes(forwardQuery)
                    )
                    .map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        disabled={forwardingBusy}
                        onClick={() => handleConfirmForward(ch.id)}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-zinc-200 transition hover:bg-zinc-800"
                      >
                        <span className="truncate">
                          <span className="text-zinc-500">#{ch.name}</span>{" "}
                          <span className="text-[10px] text-zinc-500">
                            ({srv.name})
                          </span>
                        </span>
                        <span className="text-[10px] text-indigo-400">
                          Kirim
                        </span>
                      </button>
                    ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <ServerModal
        open={serverModalOpen}
        userId={user.id}
        onClose={() => setServerModalOpen(false)}
        onSuccess={(server) => {
          setServers((prev) =>
            prev.some((s) => s.id === server.id) ? prev : [...prev, server]
          );
          handleSelectServer(server);
        }}
      />

      <ChannelModal
        open={channelModalOpen}
        server={currentServer}
        userId={user.id}
        onClose={() => setChannelModalOpen(false)}
        onSuccess={(updatedServer, newChannel) => {
          setServers((prev) =>
            prev.map((s) => (s.id === updatedServer.id ? updatedServer : s))
          );
          setActiveChannelId(newChannel.id);
        }}
      />

      {profileModalOpen && (
        <ProfileSettingsModal
          open={profileModalOpen}
          user={user}
          onClose={() => setProfileModalOpen(false)}
          onUpdated={(updatedUser) => setUser(updatedUser)}
        />
      )}

      {serverSettingsOpen && (
        <ServerSettingsModal
          open={serverSettingsOpen}
          server={currentServer}
          userId={user.id}
          members={[user, ...otherUsers]}
          onClose={() => setServerSettingsOpen(false)}
          onUpdated={handleUpdateServer}
          onDeleted={(deletedId) => {
            setServers((prev) => prev.filter((s) => s.id !== deletedId));
            setActiveNav("dm");
          }}
        />
      )}

      {roomInvite &&
        roomInvite.kind === "invite" &&
        roomCall.roomId !== roomInvite.roomId && (
          <div className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-zinc-950/95 px-6 py-12 text-white backdrop-blur-md">
            <div className="text-center">
              <p className="text-xs font-semibold tracking-widest text-indigo-400 uppercase">
                Panggilan {roomInvite.callType === "video" ? "Video" : "Suara"}{" "}
                Masuk
              </p>
              <p className="mt-1 font-mono text-xs text-zinc-400">
                Room: {roomInvite.roomId}
              </p>
            </div>

            <div className="flex flex-col items-center text-center">
              <div className="flex h-28 w-28 animate-pulse items-center justify-center rounded-full bg-indigo-600/20 text-4xl font-bold text-indigo-300 ring-2 ring-indigo-500/40">
                {roomInvite.fromUserName.slice(0, 2).toUpperCase()}
              </div>
              <h2 className="mt-5 text-2xl font-bold text-white">
                {roomInvite.fromUserName}
              </h2>
              <p className="mt-1.5 text-sm text-zinc-400">
                Sedang memanggilmu untuk bergabung...
              </p>
            </div>

            <div className="flex w-full max-w-sm items-center justify-around gap-6">
              <button
                type="button"
                onClick={handleRejectRoomInvite}
                className="flex flex-1 flex-col items-center gap-2 rounded-2xl bg-rose-600 px-6 py-4 text-sm font-semibold text-white shadow-lg transition hover:bg-rose-500"
              >
                <span>Tolak</span>
              </button>
              <button
                type="button"
                onClick={handleAcceptRoomInvite}
                className="flex flex-1 flex-col items-center gap-2 rounded-2xl bg-emerald-600 px-6 py-4 text-sm font-semibold text-white shadow-lg transition hover:bg-emerald-500"
              >
                <span>Angkat</span>
              </button>
            </div>
          </div>
        )}

      <RoomCallModal
        roomId={roomCall.roomId}
        callType={roomCall.callType}
        localUserName={user.name}
        localStream={roomCall.localStream}
        peers={roomCall.peers}
        availableUsers={otherUsers}
        isMuted={roomCall.isMuted}
        isCameraOff={roomCall.isCameraOff}
        isScreenSharing={roomCall.isScreenSharing}
        onInviteUser={(targetUserId) => void roomCall.inviteUser(targetUserId)}
        onLeave={() => void roomCall.leaveRoom()}
        onToggleMute={roomCall.toggleMute}
        onToggleCamera={roomCall.toggleCamera}
        onToggleScreenShare={() => void roomCall.toggleScreenShare()}
      />
    </div>
  );
}