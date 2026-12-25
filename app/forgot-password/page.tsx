"use client";

import Link from "next/link";
import { useState } from "react";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.message || "Gagal meminta email pemulihan.");
        return;
      }

      setSubmitted(true);
    } catch {
      setError("Terjadi kesalahan jaringan. Coba lagi.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-zinc-950 px-4 text-zinc-100">
      <section className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-xl">
        <h1 className="text-xl font-semibold text-white">Lupa password?</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Masukkan email akunmu. Kami akan mengirim tautan untuk membuat password baru.
        </p>

        {submitted ? (
          <p
            role="status"
            className="mt-5 rounded-lg border border-emerald-900/60 bg-emerald-950/40 p-3 text-sm text-emerald-300"
          >
            Jika email tersebut terdaftar, tautan pemulihan sudah dikirim. Cek inbox dan folder spam.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {error && (
              <p
                role="alert"
                className="rounded-lg border border-red-900/60 bg-red-950/50 p-3 text-sm text-red-300"
              >
                {error}
              </p>
            )}
            <label
              htmlFor="recovery-email"
              className="block text-sm font-medium text-zinc-300"
            >
              Email
              <input
                id="recovery-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-base text-white placeholder-zinc-500 focus:border-zinc-600 focus:outline-none"
              />
            </label>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-white py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-zinc-200 disabled:opacity-50"
            >
              {loading ? "Mengirim..." : "Kirim tautan pemulihan"}
            </button>
          </form>
        )}

        <Link
          href="/"
          className="mt-5 inline-block text-sm text-zinc-400 transition hover:text-white"
        >
          Kembali ke login
        </Link>
      </section>
    </main>
  );
}
