import { NextResponse } from "next/server";
import { createSupabaseAdminClient, getCurrentProfile } from "@/lib/supabase";

export interface Channel {
  id: string;
  name: string;
  description: string;
  type?: "text" | "voice";
}

export interface Server {
  id: string;
  name: string;
  initials: string;
  ownerId: string;
  inviteCode: string;
  members: string[]; // array of user IDs
  channels: Channel[];
}

const DEFAULT_SERVERS: Server[] = [
  {
    id: "general-hub",
    name: "General Hub",
    initials: "GH",
    ownerId: "system",
    inviteCode: "GENERAL1",
    members: ["*"], // "*" artinya semua user otomatis masuk server bawaan ini
    channels: [
      { id: "welcome", name: "welcome", description: "Selamat datang di server!" },
      { id: "general", name: "general", description: "Obrolan santai sehari-hari" },
      { id: "random", name: "random", description: "Share meme, link, dan hal random" },
    ],
  },
];

export async function readServers(): Promise<Server[]> {
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("servers").select("data");
  if (error) throw error;

  if (!data?.length) {
    const { error: seedError } = await admin
      .from("servers")
      .upsert(
        DEFAULT_SERVERS.map((server) => ({ id: server.id, data: server })),
        { onConflict: "id", ignoreDuplicates: true }
      );
    if (seedError) throw seedError;
    return DEFAULT_SERVERS;
  }

  return data.map((row) => row.data as Server);
}

export async function writeServers<T extends { id: string }>(servers: T[]) {
  const admin = createSupabaseAdminClient();
  const { error: upsertError } = await admin
    .from("servers")
    .upsert(servers.map((server) => ({ id: server.id, data: server })));
  if (upsertError) throw upsertError;

  const { data: existing, error: readError } = await admin
    .from("servers")
    .select("id");
  if (readError) throw readError;

  const removedIds = (existing ?? [])
    .map((row) => row.id)
    .filter((id) => !servers.some((server) => server.id === id));
  if (removedIds.length > 0) {
    const { error: deleteError } = await admin
      .from("servers")
      .delete()
      .in("id", removedIds);
    if (deleteError) throw deleteError;
  }
}

function getInitials(name: string) {
  const words = name.trim().split(/\s+/);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return name.trim().slice(0, 2).toUpperCase();
}

function generateInviteCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

// GET /api/servers?userId=...
export async function GET(request: Request) {
  try {
    const profile = await getCurrentProfile();
    if (!profile) {
      return NextResponse.json({ message: "Silakan masuk terlebih dahulu." }, { status: 401 });
    }
    const userId = new URL(request.url).searchParams.get("userId");
    if (userId !== profile.id) {
      return NextResponse.json({ message: "Tidak memiliki izin." }, { status: 403 });
    }

    const servers = await readServers();
    return NextResponse.json({
      servers: servers.filter(
        (server) => server.members.includes("*") || server.members.includes(profile.id)
      ),
    });
  } catch (error) {
    console.error("Load servers error:", error);
    return NextResponse.json({ message: "Gagal memuat server." }, { status: 500 });
  }
}

// POST /api/servers (create server atau join server)
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const profile = await getCurrentProfile();
    if (!profile) {
      return NextResponse.json({ message: "Silakan masuk terlebih dahulu." }, { status: 401 });
    }
    if (body.userId !== profile.id) {
      return NextResponse.json({ message: "Tidak memiliki izin." }, { status: 403 });
    }
    const servers = await readServers();

    // 1. CREATE SERVER
    if (body.action === "create") {
      const { name, userId } = body;
      if (!name?.trim() || !userId) {
        return NextResponse.json(
          { message: "Nama server dan userId wajib diisi." },
          { status: 400 }
        );
      }

      const serverId = `srv_${crypto.randomUUID().slice(0, 8)}`;
      const newServer: Server = {
        id: serverId,
        name: name.trim(),
        initials: getInitials(name),
        ownerId: userId,
        inviteCode: generateInviteCode(),
        members: [userId],
        channels: [
          {
            id: `${serverId}_welcome`,
            name: "welcome",
            description: `Selamat datang di ${name.trim()}!`,
          },
          {
            id: `${serverId}_general`,
            name: "general",
            description: "Obrolan utama server",
          },
        ],
      };

      servers.push(newServer);
      await writeServers(servers);

      return NextResponse.json({ server: newServer }, { status: 201 });
    }

    // 2. JOIN SERVER PAKAI INVITE CODE
    if (body.action === "join") {
      const { inviteCode, userId } = body;
      if (!inviteCode?.trim() || !userId) {
        return NextResponse.json(
          { message: "Kode invite wajib diisi." },
          { status: 400 }
        );
      }

      const target = servers.find(
        (s) => s.inviteCode.toUpperCase() === inviteCode.trim().toUpperCase()
      );

      if (!target) {
        return NextResponse.json(
          { message: "Kode invite tidak ditemukan." },
          { status: 404 }
        );
      }

      if (!target.members.includes("*") && !target.members.includes(userId)) {
        target.members.push(userId);
        await writeServers(servers);
      }

      return NextResponse.json({ server: target }, { status: 200 });
    }

    return NextResponse.json({ message: "Action tidak valid." }, { status: 400 });
  } catch (error) {
    console.error("Servers API error:", error);
    return NextResponse.json(
      { message: "Terjadi kesalahan server." },
      { status: 500 }
    );
  }
}