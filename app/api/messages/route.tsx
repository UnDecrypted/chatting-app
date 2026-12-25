import { NextResponse } from "next/server";
import { chatEmitter } from "@/lib/chatEvents";
import {
  canAccessRoom,
  canModerateMessages,
  canSendMessages,
  createSupabaseAdminClient,
  getCurrentProfile,
  getSupabaseProjectUrl,
} from "@/lib/supabase";
import { removeUploadIfUnused } from "@/lib/uploadCleanup";

export interface ReplyReference {
  id: string;
  sender: string;
  text: string;
}

export interface MessageAttachment {
  url: string;
  name: string;
  size: number;
  mimeType: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  sender: string;
  role: string;
  text: string;
  time: string;
  createdAt: string;
  replyTo?: ReplyReference | null;
  forwardedFrom?: string | null;
  attachment?: MessageAttachment | null;
}

function sanitizeReplyTo(raw: unknown): ReplyReference | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.id === "string" &&
    typeof obj.sender === "string" &&
    typeof obj.text === "string"
  ) {
    return {
      id: obj.id,
      sender: obj.sender.trim().slice(0, 80),
      text: obj.text.trim().slice(0, 300),
    };
  }
  return null;
}

function sanitizeForwardedFrom(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().slice(0, 80);
  return trimmed.length > 0 ? trimmed : null;
}

function sanitizeAttachment(raw: unknown): MessageAttachment | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.url === "string" &&
    isPublicUploadUrl(obj.url) &&
    typeof obj.name === "string" &&
    typeof obj.size === "number" &&
    Number.isFinite(obj.size) &&
    obj.size >= 0 &&
    typeof obj.mimeType === "string"
  ) {
    return {
      url: obj.url,
      name: obj.name.trim().slice(0, 160),
      size: obj.size,
      mimeType: obj.mimeType.trim().slice(0, 120),
    };
  }
  return null;
}

function isPublicUploadUrl(value: string) {
  try {
    const url = new URL(value);
    const projectUrl = getSupabaseProjectUrl();
    return Boolean(
      projectUrl &&
        url.origin === new URL(projectUrl).origin &&
        url.pathname.startsWith("/storage/v1/object/public/chat-uploads/")
    );
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  try {
    const profile = await getCurrentProfile();
    if (!profile) {
      return NextResponse.json({ message: "Silakan masuk terlebih dahulu." }, { status: 401 });
    }

    const roomId = new URL(request.url).searchParams.get("roomId");
    if (!roomId) {
      return NextResponse.json({ messages: [] }, { status: 400 });
    }
    if (!(await canAccessRoom(profile, roomId))) {
      return NextResponse.json({ message: "Tidak memiliki izin." }, { status: 403 });
    }
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("messages")
      .select("data")
      .eq("room_id", roomId)
      .order("created_at", { ascending: true });

    if (error) throw error;
    return NextResponse.json({ messages: (data ?? []).map((row) => row.data) });
  } catch (error) {
    console.error("Messages API error:", error);
    return NextResponse.json({ message: "Gagal memuat pesan." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const profile = await getCurrentProfile();
    if (!profile) {
      return NextResponse.json({ message: "Silakan masuk terlebih dahulu." }, { status: 401 });
    }

    const {
      roomId,
      senderId,
      text,
      replyTo,
      forwardedFrom,
      attachment,
    } = await request.json();
    const cleanAttachment = sanitizeAttachment(attachment);
    const cleanText = typeof text === "string" ? text.trim() : "";

    if (
      !roomId ||
      senderId !== profile.id ||
      (!cleanText && !cleanAttachment)
    ) {
      return NextResponse.json(
        { message: "Data pesan atau lampiran tidak lengkap." },
        { status: 400 }
      );
    }
    if (!(await canAccessRoom(profile, roomId))) {
      return NextResponse.json({ message: "Tidak memiliki izin." }, { status: 403 });
    }
    if (!(await canSendMessages(profile, roomId))) {
      return NextResponse.json(
        { message: "Role kamu tidak memiliki izin untuk mengirim pesan di channel ini." },
        { status: 403 }
      );
    }

    const now = new Date();
    const newMessage: ChatMessage = {
      id: crypto.randomUUID(),
      senderId: profile.id,
      sender: profile.name,
      role: String(profile.data.role ?? "user"),
      text: cleanText,
      time: now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      createdAt: now.toISOString(),
      replyTo: sanitizeReplyTo(replyTo),
      forwardedFrom: sanitizeForwardedFrom(forwardedFrom),
      attachment: cleanAttachment,
    };

    const admin = createSupabaseAdminClient();
    const { error } = await admin.from("messages").insert({
      id: newMessage.id,
      room_id: roomId,
      sender_id: profile.id,
      data: newMessage,
      created_at: newMessage.createdAt,
    });

    if (error) throw error;
    chatEmitter.emit("new_message", { roomId, message: newMessage });

    return NextResponse.json({ message: newMessage }, { status: 201 });
  } catch (error) {
    console.error("Messages API error:", error);
    return NextResponse.json({ message: "Gagal menyimpan pesan." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const profile = await getCurrentProfile();
    if (!profile) {
      return NextResponse.json({ message: "Silakan masuk terlebih dahulu." }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    let roomId = searchParams.get("roomId") ?? "";
    let messageId = searchParams.get("messageId") ?? "";

    if (!roomId || !messageId) {
      try {
        const body = await request.json();
        roomId = roomId || String(body.roomId ?? "");
        messageId = messageId || String(body.messageId ?? "");
      } catch {
        // The query string is also supported for DELETE requests.
      }
    }

    if (!roomId || !messageId) {
      return NextResponse.json(
        { message: "roomId dan messageId wajib diisi." },
        { status: 400 }
      );
    }
    if (!(await canAccessRoom(profile, roomId))) {
      return NextResponse.json({ message: "Tidak memiliki izin." }, { status: 403 });
    }

    const admin = createSupabaseAdminClient();
    const { data, error: readError } = await admin
      .from("messages")
      .select("data")
      .eq("room_id", roomId)
      .eq("id", messageId)
      .maybeSingle();

    if (readError) throw readError;
    if (!data) {
      return NextResponse.json({ message: "Pesan tidak ditemukan." }, { status: 404 });
    }

    const message = data.data as ChatMessage;
    if (
      message.senderId !== profile.id &&
      profile.data.role !== "admin" &&
      !(await canModerateMessages(profile, roomId))
    ) {
      return NextResponse.json({ message: "Tidak memiliki izin." }, { status: 403 });
    }

    const { error: deleteError } = await admin
      .from("messages")
      .delete()
      .eq("room_id", roomId)
      .eq("id", messageId);
    if (deleteError) throw deleteError;

    if (message.attachment?.url) {
      await removeUploadIfUnused(message.attachment.url);
    }

    chatEmitter.emit("delete_message", {
      roomId,
      messageId,
      senderId: message.senderId,
    });

    return NextResponse.json({ deletedId: messageId });
  } catch (error) {
    console.error("Delete message API error:", error);
    return NextResponse.json({ message: "Gagal menghapus pesan." }, { status: 500 });
  }
}
