import Link from "next/link";

export default function VerificationResult({
  success,
}: {
  success: boolean;
}) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-zinc-950 px-4 text-zinc-100">
      <section className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900 p-6 text-center">
        <h1 className="text-xl font-semibold text-white">
          {success ? "Email berhasil diverifikasi" : "Tautan verifikasi tidak valid"}
        </h1>
        <p className="mt-3 text-sm text-zinc-400">
          {success
            ? "Alamat email sudah dikonfirmasi. Silakan masuk untuk melanjutkan."
            : "Tautan mungkin sudah kedaluwarsa. Daftar ulang untuk meminta email konfirmasi baru."}
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-zinc-950"
        >
          Ke halaman masuk
        </Link>
      </section>
    </main>
  );
}
