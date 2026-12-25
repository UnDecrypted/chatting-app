import { NextResponse } from "next/server";
import {
  chatEmitter,
  type CallSignalPayload,
  type PresencePayload,
} from "@/lib/chatEvents";
import { canAccessRoom, getCurrentProfile } from "@/lib/supabase";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const userId = searchParams.get("userId");
  const profile = await getCurrentProfile();

  if (!profile) {
    return NextResponse.json({ message: "Silakan masuk terlebih dahulu." }, { status: 401 });
  }

  if (!userId || userId !== profile.id) {
    return NextResponse.json(
      { message: "Tidak memiliki izin." },
      { status: 403 }
    );
  }

  const encoder = new TextEncoder();
  let cleanupStream = () => {};

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;

      const sendEvent = (data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          cleanup();
        }
      };

      const onNewMessage = (payload: unknown) => {
        const event = payload as { roomId?: unknown };
        if (typeof event.roomId !== "string") return;
        void canAccessRoom(profile, event.roomId)
          .then((allowed) => {
            if (allowed) sendEvent({ type: "new_message", ...(payload as object) });
          })
          .catch((error: unknown) => console.error("SSE message authorization error:", error));
      };

      const onDeleteMessage = (payload: unknown) => {
        const event = payload as { roomId?: unknown };
        if (typeof event.roomId !== "string") return;
        void canAccessRoom(profile, event.roomId)
          .then((allowed) => {
            if (allowed) sendEvent({ type: "delete_message", ...(payload as object) });
          })
          .catch((error: unknown) => console.error("SSE delete authorization error:", error));
      };

      const onPresenceUpdate = (payload: PresencePayload) => {
        sendEvent({ type: "presence_update", ...payload });
      };

      const onCallSignal = (payload: CallSignalPayload) => {
        if (!payload || payload.fromUserId === userId) return;

        const isDirectToUser = Boolean(payload.toUserId && payload.toUserId === userId);
        const isRoomBroadcast = !payload.toUserId && Boolean(payload.roomId);

        if (!isDirectToUser && !isRoomBroadcast) return;
        if (isRoomBroadcast && payload.roomId) {
          void canAccessRoom(profile, payload.roomId)
            .then((allowed) => {
              if (allowed) sendEvent({ type: "call_signal", ...payload });
            })
            .catch((error: unknown) => console.error("SSE call authorization error:", error));
          return;
        }
        sendEvent({ type: "call_signal", ...payload });
      };

      chatEmitter.on("new_message", onNewMessage);
      chatEmitter.on("delete_message", onDeleteMessage);
      chatEmitter.on("presence_update", onPresenceUpdate);
      chatEmitter.on("call_signal", onCallSignal);

      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        chatEmitter.off("new_message", onNewMessage);
        chatEmitter.off("delete_message", onDeleteMessage);
        chatEmitter.off("presence_update", onPresenceUpdate);
        chatEmitter.off("call_signal", onCallSignal);
        chatEmitter.disconnectUser(userId);
        try {
          controller.close();
        } catch {
          // Stream may already have been closed by the client.
        }
        request.signal.removeEventListener("abort", cleanup);
      };
      cleanupStream = cleanup;

      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": ping\n\n"));
        } catch {
          cleanup();
        }
      }, 20000);

      chatEmitter.connectUser(userId);
      sendEvent({
        type: "presence_snapshot",
        statuses: chatEmitter.getPresenceSnapshot(),
      });

      request.signal.addEventListener("abort", cleanup, { once: true });
      if (request.signal.aborted) cleanup();
    },
    cancel() {
      cleanupStream();
    },
  });

  return new NextResponse(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}