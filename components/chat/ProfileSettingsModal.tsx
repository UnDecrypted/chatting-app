"use client";

import { useRef, useState } from "react";
import { CloseLinear } from "@icons-d2/react";
import type { SafeUser } from "./types";

interface ProfileSettingsModalProps {
  open: boolean;
  user: SafeUser;
  onClose: () => void;
  onUpdated: (updatedUser: SafeUser) => void;
}

const COLOR_OPTIONS = [
  { label: "Indigo", value: "bg-indigo-600" },
  { label: "Emerald", value: "bg-emerald-600" },
  { label: "Rose", value: "bg-rose-600" },
  { label: "Amber", value: "bg-amber-600" },
  { label: "Sky", value: "bg-sky-600" },
  { label: "Zinc", value: "bg-zinc-800" },
];

export default function ProfileSettingsModal({
  open,
  user,
  onClose,
  onUpdated,
}: ProfileSettingsModalProps) {
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [bio, setBio] = useState(user.bio ?? "");

  const [avatarColor, setAvatarColor] = useState(user.avatarColor || "bg-indigo-600");
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl || "");
  const [bannerColor, setBannerColor] = useState(user.bannerColor || "bg-zinc-800");
  const [bannerUrl, setBannerUrl] = useState(user.bannerUrl || "");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const [uploadingType, setUploadingType] = useState<"avatar" | "banner" | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [loading, setLoading] = useState(false);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const hasChanges =
    name.trim() !== user.name ||
    email.trim().toLowerCase() !== user.email.toLowerCase() ||
    bio.trim() !== (user.bio ?? "") ||
    avatarColor !== (user.avatarColor || "bg-indigo-600") ||
    bannerColor !== (user.bannerColor || "bg-zinc-800") ||
    newPassword.length > 0;

  const saveMediaImmediately = async (mediaOverrides: {
    avatarUrl?: string;
    bannerUrl?: string;
  }) => {
    try {
      const res = await fetch("/api/users/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.id,
          name: user.name,
          email: user.email,
          bio: user.bio ?? "",
          avatarColor: user.avatarColor || "bg-indigo-600",
          avatarUrl:
            mediaOverrides.avatarUrl !== undefined
              ? mediaOverrides.avatarUrl
              : avatarUrl,
          bannerColor: user.bannerColor || "bg-zinc-800",
          bannerUrl:
            mediaOverrides.bannerUrl !== undefined
              ? mediaOverrides.bannerUrl
              : bannerUrl,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || "Gagal memperbarui gambar.");
        return;
      }

      localStorage.setItem("user", JSON.stringify(data.user));
      onUpdated(data.user);
    } catch {
      setErrorMsg("Terjadi kesalahan jaringan.");
    }
  };

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    type: "avatar" | "banner"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingType(type);
    setErrorMsg("");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || "Gagal upload gambar.");
        return;
      }

      if (type === "avatar") {
        setAvatarUrl(data.url);
        await saveMediaImmediately({ avatarUrl: data.url });
      } else {
        setBannerUrl(data.url);
        await saveMediaImmediately({ bannerUrl: data.url });
      }
    } catch {
      setErrorMsg("Gagal mengunggah gambar.");
    } finally {
      setUploadingType(null);
      e.target.value = "";
    }
  };

  const handleRemoveImage = async (
    e: React.MouseEvent,
    type: "avatar" | "banner"
  ) => {
    e.stopPropagation();
    setErrorMsg("");
    if (type === "avatar") {
      setAvatarUrl("");
      await saveMediaImmediately({ avatarUrl: "" });
    } else {
      setBannerUrl("");
      await saveMediaImmediately({ bannerUrl: "" });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!hasChanges) {
      onClose();
      return;
    }

    setErrorMsg("");
    setLoading(true);

    try {
      const res = await fetch("/api/users/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.id,
          name,
          email,
          bio,
          avatarColor,
          avatarUrl,
          bannerColor,
          bannerUrl,
          currentPassword: currentPassword || undefined,
          newPassword: newPassword || undefined,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setErrorMsg(data.message || "Gagal menyimpan profil.");
        return;
      }

      localStorage.setItem("user", JSON.stringify(data.user));
      onUpdated(data.user);
      onClose();
    } catch {
      setErrorMsg("Terjadi kesalahan jaringan.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-xs">
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
        {/* Header */}
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">User Settings</h2>
          <button
            onClick={onClose}
            aria-label="Tutup pengaturan profil"
            className="rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
          >
            <CloseLinear size={16} />
          </button>
        </div>

        {/* Hidden File Inputs */}
        <input
          ref={avatarInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => handleImageUpload(e, "avatar")}
          className="hidden"
        />
        <input
          ref={bannerInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => handleImageUpload(e, "banner")}
          className="hidden"
        />

        {/* Preview Kartu Profil (Klik Banner / Avatar langsung untuk ganti) */}
        <div className="mb-5 overflow-hidden rounded-xl border border-zinc-800/80 bg-zinc-950">
          {/* Area Banner Klik-able */}
          <div
            onClick={() => bannerInputRef.current?.click()}
            title="Klik untuk ganti banner"
            className={`group relative h-24 w-full cursor-pointer ${bannerColor}`}
          >
            {bannerUrl && (
              <img
                src={bannerUrl}
                alt="Profile Banner"
                className="h-full w-full object-cover"
              />
            )}

            {/* Overlay saat hover banner */}
            <div className="absolute inset-0 flex items-center justify-center bg-black/45 text-xs font-semibold text-white opacity-0 transition group-hover:opacity-100">
              {uploadingType === "banner" ? "Uploading..." : "Ubah Banner"}
            </div>

            {/* Tombol hapus kecil jika banner ada */}
            {bannerUrl && (
              <button
                type="button"
                onClick={(e) => handleRemoveImage(e, "banner")}
                aria-label="Hapus banner"
                title="Hapus Banner"
                className="absolute top-2 right-2 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-xs text-zinc-200 opacity-0 transition hover:bg-red-600 hover:text-white group-hover:opacity-100"
              >
                <CloseLinear size={14} />
              </button>
            )}
          </div>

          {/* Info Bawah Banner */}
          <div className="px-4 pb-4">
            <div className="-mt-9 mb-2 flex items-end justify-between">
              {/* Avatar Klik-able */}
              <div className="group relative">
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  title="Klik untuk ganti avatar"
                  className={`relative flex h-18 w-18 cursor-pointer items-center justify-center overflow-hidden rounded-full border-4 border-zinc-950 text-xl font-bold uppercase text-white ${avatarColor}`}
                >
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    (name || user.name).slice(0, 2)
                  )}
                  <span className="absolute inset-0 flex items-center justify-center bg-black/55 text-[10px] font-semibold opacity-0 transition group-hover:opacity-100">
                    {uploadingType === "avatar" ? "..." : "Ganti"}
                  </span>
                </button>

                {/* Tombol hapus kecil jika avatar ada */}
                {avatarUrl ? (
                  <button
                    type="button"
                    onClick={(e) => handleRemoveImage(e, "avatar")}
                    aria-label="Hapus avatar"
                    title="Hapus Avatar"
                    className="absolute -top-0.5 -right-0.5 z-10 flex h-5 w-5 items-center justify-center rounded-full border border-zinc-950 bg-zinc-800 text-[10px] text-zinc-200 opacity-0 transition hover:bg-red-600 hover:text-white group-hover:opacity-100"
                  >
                    <CloseLinear size={12} />
                  </button>
                ) : (
                  <span className="absolute right-1 bottom-1 h-3.5 w-3.5 rounded-full border-2 border-zinc-950 bg-emerald-500" />
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <p className="truncate font-semibold text-white">{name || "Nama User"}</p>
              <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-zinc-300">
                {user.role}
              </span>
            </div>
            <p className="truncate text-xs text-zinc-400">{email}</p>
            {bio && <p className="mt-1.5 text-xs text-zinc-300">{bio}</p>}
          </div>
        </div>

        {errorMsg && (
          <div className="mb-4 rounded-lg border border-red-900/60 bg-red-950/50 px-3.5 py-2.5 text-xs text-red-300">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Warna Avatar & Banner */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Warna Avatar
              </label>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {COLOR_OPTIONS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => setAvatarColor(c.value)}
                    className={`h-6 w-6 rounded-full transition ${c.value} ${
                      avatarColor === c.value
                        ? "ring-2 ring-white ring-offset-2 ring-offset-zinc-900"
                        : "opacity-75 hover:opacity-100"
                    }`}
                  />
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Warna Banner
              </label>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {COLOR_OPTIONS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => setBannerColor(c.value)}
                    className={`h-6 w-6 rounded-full transition ${c.value} ${
                      bannerColor === c.value
                        ? "ring-2 ring-white ring-offset-2 ring-offset-zinc-900"
                        : "opacity-75 hover:opacity-100"
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300">
              Display Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-zinc-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300">
              Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-zinc-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300">
              Bio / Status
            </label>
            <input
              type="text"
              maxLength={80}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Sedang ngoding Next.js..."
              className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:border-zinc-500 focus:outline-none"
            />
          </div>

          {/* Ganti Password */}
          <div className="border-t border-zinc-800 pt-4">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Ganti Password (Opsional)
            </p>
            <div className="space-y-3">
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Password lama"
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:border-zinc-500 focus:outline-none"
              />
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Password baru (min. 6 karakter)"
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:border-zinc-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Tombol Dinamis: Simpan Perubahan vs Close */}
          <div className="flex items-center justify-end pt-2">
            {hasChanges ? (
              <button
                type="submit"
                disabled={loading || uploadingType !== null}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
              >
                {loading ? "Menyimpan..." : "Simpan Perubahan"}
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-zinc-800 px-4 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-700 hover:text-white"
              >
                Close
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}