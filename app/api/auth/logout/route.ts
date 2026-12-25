import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase";

export async function POST() {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signOut();
  if (error) {
    console.error("Logout API error:", error);
    return NextResponse.json({ message: "Gagal keluar dari akun." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
