import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const isInvite = request.nextUrl.searchParams.get("invite") === "1";
  const isRecovery = request.nextUrl.searchParams.get("recovery") === "1";
  if (code) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(
        new URL(
          isInvite || isRecovery ? "/set-password" : "/email-verified",
          request.url
        )
      );
    }
    console.error("Email confirmation callback error:", error);
  }

  return NextResponse.redirect(
    new URL("/email-verification-failed", request.url)
  );
}
