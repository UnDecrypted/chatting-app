import { NextResponse } from "next/server";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
  getCurrentProfile,
  toSafeUser,
} from "@/lib/supabase";

export async function POST(request: Request) {
  try {
    const profile = await getCurrentProfile();
    if (!profile) {
      return NextResponse.json(
        { message: "Tautan tidak valid atau kedaluwarsa. Minta email baru." },
        { status: 401 }
      );
    }

    const { password } = await request.json();
    if (typeof password !== "string" || password.length < 6) {
      return NextResponse.json(
        { message: "Password baru minimal 6 karakter." },
        { status: 400 }
      );
    }

    const supabase = await createSupabaseServerClient();
    const { error: passwordError } = await supabase.auth.updateUser({ password });
    if (passwordError) {
      return NextResponse.json({ message: passwordError.message }, { status: 400 });
    }

    const data = { ...profile.data, isVerified: true };
    const admin = createSupabaseAdminClient();
    const { error: profileError } = await admin
      .from("profiles")
      .update({ data })
      .eq("id", profile.id);
    if (profileError) throw profileError;

    return NextResponse.json({ user: toSafeUser({ ...profile, data }) });
  } catch (error) {
    console.error("Set password API error:", error);
    return NextResponse.json({ message: "Gagal menyimpan password baru." }, { status: 500 });
  }
}
