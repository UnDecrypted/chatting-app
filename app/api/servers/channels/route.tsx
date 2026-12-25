import { NextResponse } from "next/server";
import { readServers, writeServers } from "@/app/api/servers/route";
import { getCurrentProfile } from "@/lib/supabase";

// POST /api/servers/channels
export async function POST(request: Request) {
  try {
    const { serverId, name, description } = await request.json();
    const profile = await getCurrentProfile();
    if (!profile) {
      return NextResponse.json({ message: "Silakan masuk terlebih dahulu." }, { status: 401 });
    }

    if (!serverId || !name?.trim()) {
      return NextResponse.json(
        { message: "Server ID dan nama channel wajib diisi." },
        { status: 400 }
      );
    }

    const servers = await readServers();
    const server = servers.find((s) => s.id === serverId);

    if (!server) {
      return NextResponse.json(
        { message: "Server tidak ditemukan." },
        { status: 404 }
      );
    }
    if (!server.members.includes("*") && !server.members.includes(profile.id)) {
      return NextResponse.json({ message: "Tidak memiliki izin." }, { status: 403 });
    }

    // Format nama channel ala Discord (huruf kecil & spasi jadi tanda hubung)
    const slugName = name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, "")
      .replace(/\s+/g, "-");

    if (!slugName) {
      return NextResponse.json(
        { message: "Nama channel tidak valid." },
        { status: 400 }
      );
    }

    const newChannel = {
      id: `${serverId}_${slugName}_${crypto.randomUUID().slice(0, 4)}`,
      name: slugName,
      description: description?.trim() || `Diskusi di #${slugName}`,
    };

    server.channels.push(newChannel);
    await writeServers(servers);

    return NextResponse.json({ channel: newChannel, server }, { status: 201 });
  } catch (error) {
    console.error("Create channel error:", error);
    return NextResponse.json(
      { message: "Gagal membuat channel." },
      { status: 500 }
    );
  }
}