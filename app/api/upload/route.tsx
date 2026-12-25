import { NextResponse } from "next/server";
import { createSupabaseAdminClient, getCurrentProfile } from "@/lib/supabase";
import { removeUploadIfUnused } from "@/lib/uploadCleanup";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const BUCKET = "chat-uploads";

export async function POST(request: Request) {
  try {
    const profile = await getCurrentProfile();
    if (!profile) {
      return NextResponse.json({ message: "Silakan masuk terlebih dahulu." }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!file || !(file instanceof File)) {
      return NextResponse.json({ message: "File tidak ditemukan." }, { status: 400 });
    }
    if (file.size === 0) {
      return NextResponse.json({ message: "File kosong." }, { status: 400 });
    }
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ message: "Ukuran file maksimal 10 MB." }, { status: 400 });
    }

    const ext = file.name.match(/\.[a-zA-Z0-9]{1,10}$/)?.[0] ?? "";
    const safeBase =
      file.name
        .slice(0, file.name.length - ext.length)
        .replace(/[^a-zA-Z0-9_-]/g, "_")
        .slice(0, 40) || "file";
    const objectPath = `uploads/${crypto.randomUUID()}_${safeBase}${ext}`;

    const admin = createSupabaseAdminClient();
    const { error } = await admin.storage
      .from(BUCKET)
      .upload(objectPath, await file.arrayBuffer(), {
        contentType: file.type || "application/octet-stream",
        upsert: false,
      });
    if (error) throw error;

    const { data } = admin.storage.from(BUCKET).getPublicUrl(objectPath);
    return NextResponse.json(
      {
        url: data.publicUrl,
        name: file.name,
        size: file.size,
        mimeType: file.type || "application/octet-stream",
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Upload API error:", error);
    return NextResponse.json({ message: "Gagal mengunggah file." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const url = new URL(request.url).searchParams.get("url");
  if (!url) {
    return NextResponse.json({ message: "URL upload tidak valid." }, { status: 400 });
  }

  try {
    const profile = await getCurrentProfile();
    if (!profile) {
      return NextResponse.json({ message: "Silakan masuk terlebih dahulu." }, { status: 401 });
    }
    const deleted = await removeUploadIfUnused(url);
    return NextResponse.json({ deleted });
  } catch (error) {
    console.error("Upload cleanup error:", error);
    return NextResponse.json({ message: "Gagal membersihkan file upload." }, { status: 500 });
  }
}
