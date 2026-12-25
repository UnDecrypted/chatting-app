import { NextResponse } from "next/server";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
  toSafeUser,
} from "@/lib/supabase";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!email || !password) {
      return NextResponse.json(
        { message: "Email dan password wajib diisi." },
        { status: 400 }
      );
    }

    const supabase = await createSupabaseServerClient();
    const { data: authData, error: authError } =
      await supabase.auth.signInWithPassword({ email, password });

    if (authError || !authData.user || !authData.session) {
      return NextResponse.json(
        {
          message: authError?.message.includes("Email not confirmed")
            ? "Konfirmasi email dari Gmail terlebih dahulu."
            : "Email atau password salah.",
        },
        { status: 401 }
      );
    }

    const admin = createSupabaseAdminClient();
    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("id, auth_user_id, email, name, data")
      .eq("auth_user_id", authData.user.id)
      .single();

    if (profileError) throw profileError;

    const updatedData = {
      ...profile.data,
      isVerified: Boolean(authData.user.email_confirmed_at),
      lastLoginAt: new Date().toISOString(),
      loginCount: Number(profile.data.loginCount ?? 0) + 1,
    };
    const { error: updateError } = await admin
      .from("profiles")
      .update({ data: updatedData })
      .eq("id", profile.id);

    if (updateError) throw updateError;

    return NextResponse.json(
      { message: "Login berhasil!", user: toSafeUser({ ...profile, data: updatedData }) },
      { status: 200 }
    );
  } catch (error) {
    console.error("Login API error:", error);
    if (
      error instanceof Error &&
      error.message.includes("SUPABASE_SECRET_KEY")
    ) {
      return NextResponse.json(
        {
          message:
            "Konfigurasi server Supabase belum lengkap. Tambahkan SUPABASE_SECRET_KEY ke .env.local lalu restart aplikasi.",
        },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { message: "Terjadi kesalahan pada server." },
      { status: 500 }
    );
  }
}
