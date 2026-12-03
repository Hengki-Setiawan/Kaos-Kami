import Link from "next/link";
import { Navbar } from "@/components/ui/Navbar";

/** Halaman 404 kustom — gaya obsidian, arahkan ke katalog/studio. */
export default function NotFound() {
  return (
    <div className="min-h-[100dvh] bg-canvas text-text-primary flex flex-col font-mono">
      <Navbar />
      <div className="flex-1 flex flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-brand-accent font-black text-6xl">404</p>
      <h1 className="font-display text-xl sm:text-2xl font-bold uppercase tracking-tight">Halaman tidak ditemukan</h1>
      <p className="text-text-muted text-sm max-w-sm font-sans">
        Alamatnya salah ketik atau sudah dipindahkan. Kembali ke beranda, katalog, atau studio desain 3D.
      </p>
      <div className="flex flex-wrap justify-center gap-3 mt-2 font-sans">
        <Link
          href="/"
          className="px-5 py-2.5 rounded-xl bg-surface border border-border-subtle hover:border-brand-accent text-text-primary font-bold text-xs uppercase tracking-wider transition-colors"
        >
          Beranda
        </Link>
        <Link
          href="/catalog"
          className="px-5 py-2.5 rounded-xl bg-brand-accent text-white font-bold text-xs uppercase tracking-wider hover:brightness-110 transition-[filter]"
        >
          Katalog
        </Link>
        <Link
          href="/studio"
          className="px-5 py-2.5 rounded-xl bg-surface border border-border-subtle hover:border-brand-accent text-text-primary font-bold text-xs uppercase tracking-wider transition-colors"
        >
          Studio 3D
        </Link>
      </div>
      </div>
    </div>
  );
}
