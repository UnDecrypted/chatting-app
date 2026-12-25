import { NextResponse } from "next/server";
import { chatEmitter } from "@/lib/chatEvents";
import { getCurrentProfile } from "@/lib/supabase";

export async function POST(request: Request) {
  try {
    const { userId, status } = await request.json();
    const profile = await getCurrentProfile();
    if (!profile) {
      return NextResponse.json({ message: "Silakan masuk terlebih dahulu." }, { status: 401 });
    }

    if (
      typeof userId !== "string" ||
      userId !== profile.id ||
      (status !== "online" && status !== "away" && status !== "offline")
    ) {
      return NextResponse.json(
        { message: "userId dan status online/away/offline wajib valid." },
        { status: 400 }
      );
    }

    chatEmitter.setUserStatus(userId, status);
    return NextResponse.json({ ok: true, status }, { status: 200 });
  } catch (error) {
    console.error("Presence API error:", error);
    return NextResponse.json(
      { message: "Gagal memperbarui status." },
      { status: 500 }
    );
  }
}