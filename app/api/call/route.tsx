import { NextRequest, NextResponse } from "next/server";
import {
  chatEmitter,
  type CallMediaType,
  type CallSignalPayload,
  type CallSignalType,
} from "@/lib/chatEvents";
import { canAccessRoom, getCurrentProfile } from "@/lib/supabase";

export type { CallMediaType, CallSignalType } from "@/lib/chatEvents";

export interface CallSignalBody {
  signalType: CallSignalType;
  fromUserId: string;
  fromUserName?: string;
  toUserId?: string;
  roomId?: string;
  callType?: CallMediaType;
  data?: unknown;
}

const VALID_SIGNAL_TYPES = new Set<CallSignalType>([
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

const ROOM_BROADCAST_SIGNALS = new Set<CallSignalType>([
  "join",
  "leave",
  "mute-state",
  "reject",
  "end",
]);

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as Partial<CallSignalBody>;
    const profile = await getCurrentProfile();
    if (!profile) {
      return NextResponse.json({ message: "Silakan masuk terlebih dahulu." }, { status: 401 });
    }
    const {
      signalType,
      fromUserId,
      fromUserName,
      toUserId,
      roomId,
      callType,
      data,
    } = body;

    if (!signalType || !VALID_SIGNAL_TYPES.has(signalType)) {
      return NextResponse.json(
        { message: "signalType tidak valid." },
        { status: 400 }
      );
    }

    const requiresTargetUser = !ROOM_BROADCAST_SIGNALS.has(signalType);

    if (fromUserId !== profile.id || (requiresTargetUser && !toUserId)) {
      return NextResponse.json(
        {
          message: requiresTargetUser
            ? "fromUserId dan toUserId wajib diisi."
            : "fromUserId wajib diisi.",
        },
        { status: 400 }
      );
    }
    if (roomId && !(await canAccessRoom(profile, roomId))) {
      return NextResponse.json({ message: "Tidak memiliki izin ke room ini." }, { status: 403 });
    }

    const payload: CallSignalPayload = {
      signalType,
      fromUserId,
      fromUserName,
      toUserId: toUserId ?? "",
      roomId,
      callType,
      data,
    };

    chatEmitter.emit("call_signal", payload);

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    console.error("Error in POST /api/call:", error);
    return NextResponse.json(
      { message: "Gagal memproses sinyal panggilan." },
      { status: 500 }
    );
  }
}