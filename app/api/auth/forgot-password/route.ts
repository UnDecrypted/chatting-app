import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase";

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    const emailValue =
      typeof body === "object" && body !== null && "email" in body
        ? body.email
        : undefined;
    const email =
      typeof emailValue === "string" ? emailValue.trim().toLowerCase() : "";

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { message: "Masukkan alamat email yang valid." },
        { status: 400 }
      );
    }

    const supabase = await createSupabaseServerClient();
    const origin = new URL(request.url).origin;
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${origin}/auth/callback?recovery=1`,
    });

    if (error) {
      console.error("Password recovery email error:", error);
      return NextResponse.json(
        { message: "Email pemulihan gagal dikirim. Coba lagi nanti." },
        { status: 502 }
      );
    }

    return NextResponse.json({
      message:
        "Jika email tersebut terdaftar, tautan pemulihan sudah dikirim.",
    });
  } catch (error) {
    console.error("Forgot password API error:", error);
    return NextResponse.json(
      { message: "Permintaan pemulihan gagal diproses. Coba lagi nanti." },
      { status: 500 }
    );
  }
}
