import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createSupabaseAdminClient, getCurrentProfile } from "@/lib/supabase";

export async function GET(request: Request) {
  await cookies();
  try {
    const currentProfile = await getCurrentProfile();
    if (!currentProfile) {
      return NextResponse.json({ message: "Silakan masuk terlebih dahulu." }, { status: 401 });
    }
    const requestedUserId = new URL(request.url).searchParams.get("currentUserId");
    if (requestedUserId && requestedUserId !== currentProfile.id) {
      return NextResponse.json({ message: "Tidak memiliki izin." }, { status: 403 });
    }

    const admin = createSupabaseAdminClient();
    const { data: profiles, error: profilesError } = await admin
      .from("profiles")
      .select("id, name, email, data")
      .neq("id", currentProfile.id);
    if (profilesError) throw profilesError;

    const roomIds = (profiles ?? []).map(
      (profile) => `dm_${[currentProfile.id, profile.id].sort().join("_")}`
    );
    const latestMessages = new Map<string, { createdAt: string; text: string }>();

    if (roomIds.length > 0) {
      const { data: messages, error: messagesError } = await admin
        .from("messages")
        .select("room_id, data, created_at")
        .in("room_id", roomIds)
        .order("created_at", { ascending: false });
      if (messagesError) throw messagesError;

      for (const row of messages ?? []) {
        if (!latestMessages.has(row.room_id)) {
          latestMessages.set(row.room_id, {
            createdAt: row.created_at,
            text: typeof row.data.text === "string" ? row.data.text : "",
          });
        }
      }
    }

    const users = (profiles ?? [])
      .map((profile) => {
        const roomId = `dm_${[currentProfile.id, profile.id].sort().join("_")}`;
        const last = latestMessages.get(roomId);
        return {
          ...profile.data,
          id: profile.id,
          name: profile.name,
          email: profile.email,
          isVerified: Boolean(profile.data.isVerified),
          lastMessageAt: last?.createdAt ?? null,
          lastMessage: last?.text ?? "",
        };
      })
      .sort((a, b) => {
        if (!a.lastMessageAt && !b.lastMessageAt) return a.name.localeCompare(b.name);
        if (!a.lastMessageAt) return 1;
        if (!b.lastMessageAt) return -1;
        return new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime();
      });

    return NextResponse.json({ users });
  } catch (error) {
    console.error("Users API error:", error);
    return NextResponse.json({ message: "Gagal memuat daftar pengguna." }, { status: 500 });
  }
}
