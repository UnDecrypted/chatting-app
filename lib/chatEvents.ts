import { EventEmitter } from "events";

export type PresenceStatus = "online" | "away" | "offline";

export interface PresencePayload {
  userId: string;
  status: PresenceStatus;
}

export type CallSignalType =
  | "join"
  | "leave"
  | "invite"
  | "offer"
  | "answer"
  | "ice-candidate"
  | "mute-state"
  | "reject"
  | "end";

export type CallMediaType = "audio" | "video";

export interface CallSignalPayload {
  signalType: CallSignalType;
  fromUserId: string;
  fromUserName?: string;
  toUserId: string;
  roomId?: string;
  callType?: CallMediaType;
  data?: unknown;
}

class ChatEventEmitter extends EventEmitter {
  public userStatuses = new Map<string, PresenceStatus>();
  public connectionCounts = new Map<string, number>();

  public connectUser(userId: string): void {
    const connectionCount = this.connectionCounts.get(userId) ?? 0;
    this.connectionCounts.set(userId, connectionCount + 1);

    const status = this.userStatuses.get(userId);
    const nextStatus = status && status !== "offline" ? status : "online";
    this.userStatuses.set(userId, nextStatus);
    this.emit(
      "presence_update",
      { userId, status: nextStatus } satisfies PresencePayload
    );
  }

  public disconnectUser(userId: string): void {
    const nextCount = Math.max(0, (this.connectionCounts.get(userId) ?? 0) - 1);
    if (nextCount > 0) {
      this.connectionCounts.set(userId, nextCount);
      return;
    }

    this.connectionCounts.delete(userId);
    this.userStatuses.delete(userId);
    this.emit("presence_update", {
      userId,
      status: "offline",
    } satisfies PresencePayload);
  }

  public setUserStatus(userId: string, status: PresenceStatus): void {
    if (!this.connectionCounts.has(userId)) return;
    if (this.userStatuses.get(userId) === status) return;

    if (status === "offline") {
      this.userStatuses.delete(userId);
    } else {
      this.userStatuses.set(userId, status);
    }
    this.emit(
      "presence_update",
      { userId, status } satisfies PresencePayload
    );
  }

  public getPresenceSnapshot(): Record<string, PresenceStatus> {
    return Object.fromEntries(this.userStatuses);
  }

  public emitCallSignal(payload: CallSignalPayload): void {
    this.emit("call_signal", payload);
  }
}

type ChatEmitterState = EventEmitter & {
  connectionCounts?: Map<string, number>;
  onlineCounts?: Map<string, number>;
  userStatuses?: Map<string, PresenceStatus>;
};

const globalForChat = globalThis as typeof globalThis & {
  chatEmitter?: ChatEventEmitter;
};

const existing = globalForChat.chatEmitter;
const chatEmitter =
  existing instanceof EventEmitter
    ? (existing as ChatEmitterState as ChatEventEmitter)
    : new ChatEventEmitter();

if (existing instanceof EventEmitter) {
  Object.setPrototypeOf(chatEmitter, ChatEventEmitter.prototype);
  const state = chatEmitter as ChatEmitterState;
  state.connectionCounts ??= state.onlineCounts ?? new Map<string, number>();
  state.userStatuses ??= new Map<string, PresenceStatus>();
}

globalForChat.chatEmitter = chatEmitter;

export { chatEmitter };