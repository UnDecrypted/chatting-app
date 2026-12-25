"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setStatus(null);

    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();

      if (!res.ok) {
        setStatus({ type: "error", text: data.message || "Login gagal." });
      } else {
        // Simpan data user ke localStorage
        localStorage.setItem("user", JSON.stringify(data.user));
        // Langsung pindah ke halaman /chat
        router.push("/chat");
      }
    } catch {
      setStatus({ type: "error", text: "Terjadi kesalahan. Coba lagi." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col justify-center bg-zinc-950 px-4 py-8 font-sans text-zinc-100 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-sm rounded-2xl border border-zinc-800/80 bg-zinc-900/70 p-6 shadow-xl backdrop-blur sm:max-w-md sm:p-8 md:p-10">
        <div className="mb-6 text-center sm:mb-8">
          <h1 className="text-xl font-semibold tracking-tight text-white sm:text-2xl md:text-3xl">
            Welcome back
          </h1>
          <p className="mt-2 text-xs text-zinc-400 sm:text-sm">
            Enter your credentials to access your account
          </p>
        </div>

        {status && (
          <div className="mb-5 rounded-lg border border-red-900/60 bg-red-950/50 px-4 py-3 text-xs text-red-300 sm:text-sm">
            {status.text}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
          <div>
            <label htmlFor="email" className="block text-xs font-medium text-zinc-300 sm:text-sm">
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@example.com"
              className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-base text-zinc-100 placeholder-zinc-500 transition focus:border-zinc-500 focus:outline-none focus:ring-1 focus:ring-zinc-500 sm:text-sm"
            />
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="password" className="block text-xs font-medium text-zinc-300 sm:text-sm">
                Password
              </label>
              <Link
                href="/forgot-password"
                className="text-xs text-zinc-400 transition hover:text-zinc-200"
              >
                Forgot password?
              </Link>
            </div>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-base text-zinc-100 placeholder-zinc-500 transition focus:border-zinc-500 focus:outline-none focus:ring-1 focus:ring-zinc-500 sm:text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-2 w-full rounded-lg bg-white py-3 text-sm font-semibold text-zinc-950 transition hover:bg-zinc-200 active:scale-[0.99] disabled:opacity-50 sm:py-2.5"
          >
            {loading ? "Signing In..." : "Sign In"}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-zinc-400 sm:mt-8 sm:text-sm">
          Don&apos;t have an account?{" "}
          <Link href="/register" className="font-medium text-white underline-offset-4 hover:underline">
            Sign up
          </Link>
        </p>
      </div>
    </div>
  );
}