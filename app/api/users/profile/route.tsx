import { NextResponse } from "next/server";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
  getCurrentProfile,
  toSafeUser,
} from "@/lib/supabase";
import { removeUploadIfUnused } from "@/lib/uploadCleanup";

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const profile = await getCurrentProfile();
    if (!profile) {
      return NextResponse.json({ message: "Silakan masuk terlebih dahulu." }, { status: 401 });
    }

    const {
      userId,
      name,
      email,
      bio,
      avatarColor,
      avatarUrl,
      bannerColor,
      bannerUrl,
      currentPassword,
      newPassword,
    } = body;

    if (userId !== profile.id) {
      return NextResponse.json({ message: "Tidak memiliki izin." }, { status: 403 });
    }
    if (typeof name !== "string" || !name.trim() || typeof email !== "string" || !email.trim()) {
      return NextResponse.json({ message: "Nama dan email wajib diisi." }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const normalizedEmail = email.trim().toLowerCase();
    let emailConfirmationPending = false;
    if (normalizedEmail !== profile.email.toLowerCase()) {
      const { error } = await supabase.auth.updateUser({ email: normalizedEmail });
      if (error) {
        return NextResponse.json({ message: error.message }, { status: 400 });
      }
      emailConfirmationPending = true;
    }

    if (newPassword) {
      if (typeof currentPassword !== "string" || !currentPassword) {
        return NextResponse.json(
          { message: "Masukkan password saat ini untuk menggantinya." },
          { status: 400 }
        );
      }
      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email: profile.email,
        password: currentPassword,
      });
      if (verifyError) {
        return NextResponse.json({ message: "Password saat ini tidak sesuai." }, { status: 401 });
      }
      const { error: passwordError } = await supabase.auth.updateUser({
        password: String(newPassword),
      });
      if (passwordError) {
        return NextResponse.json({ message: passwordError.message }, { status: 400 });
      }
    }

    const nextAvatarUrl = avatarUrl ?? profile.data.avatarUrl ?? "";
    const nextBannerUrl = bannerUrl ?? profile.data.bannerUrl ?? "";
    const oldMedia = [profile.data.avatarUrl, profile.data.bannerUrl].filter(
      (url): url is string =>
        typeof url === "string" &&
        url.length > 0 &&
        url !== nextAvatarUrl &&
        url !== nextBannerUrl
    );
    const nextData = {
      ...profile.data,
      bio: typeof bio === "string" ? bio.trim() : "",
      avatarColor: avatarColor || profile.data.avatarColor || "bg-indigo-600",
      avatarUrl: nextAvatarUrl,
      bannerColor: bannerColor || profile.data.bannerColor || "bg-zinc-800",
      bannerUrl: nextBannerUrl,
    };

    const admin = createSupabaseAdminClient();
    const { error: updateError } = await admin
      .from("profiles")
      .update({ name: name.trim(), data: nextData })
      .eq("id", profile.id);
    if (updateError) throw updateError;

    for (const url of oldMedia) {
      await removeUploadIfUnused(url);
    }

    return NextResponse.json({
      message: emailConfirmationPending
        ? "Profil diperbarui. Periksa email baru untuk mengonfirmasi perubahan alamat."
        : "Profil berhasil diperbarui!",
      user: toSafeUser({
        ...profile,
        name: name.trim(),
        data: nextData,
      }),
    });
  } catch (error) {
    console.error("Update profile error:", error);
    return NextResponse.json({ message: "Gagal memperbarui profil." }, { status: 500 });
  }
}
