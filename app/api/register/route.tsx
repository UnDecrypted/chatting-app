import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!name || !email || password.length < 6) {
      return NextResponse.json(
        { message: "Nama, email, dan password minimal 6 karakter wajib diisi." },
        { status: 400 }
      );
    }

    const supabase = await createSupabaseServerClient();
    const origin = new URL(request.url).origin;
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${origin}/auth/callback`,
        data: {
          name,
          profile_data: {
            role: "user",
            bio: "",
            avatarColor: "bg-indigo-600",
            avatarUrl: "",
            bannerColor: "bg-zinc-800",
            bannerUrl: "",
            createdAt: new Date().toISOString(),
            lastLoginAt: null,
            loginCount: 0,
            isVerified: false,
          },
        },
      },
    });

    if (error) {
      return NextResponse.json({ message: error.message }, { status: 400 });
    }

    return NextResponse.json(
      {
        message: "Akun dibuat. Periksa inbox Gmail dan konfirmasi alamat email sebelum masuk.",
        user: data.user
          ? {
              id: data.user.id,
              name,
              email,
              role: "user",
              isVerified: false,
            }
          : null,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Register API error:", error);
    return NextResponse.json(
      { message: "Registrasi gagal. Pastikan konfigurasi Supabase sudah benar." },
      { status: 500 }
    );
  }
}
