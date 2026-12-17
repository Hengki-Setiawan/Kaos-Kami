import Link from "next/link";
import { Navbar } from "@/components/ui/Navbar";
import { Footer } from "@/components/ui/Footer";
import { SHOP_SUPPORT_EMAIL } from "@/lib/shop";

export const metadata = {
  title: "Kebijakan Cookie · Kaos Kami Makassar",
  description: "Daftar cookie esensial, analitik, dan kontrol privasi di Kaos Kami.",
  alternates: { canonical: "/cookies" },
};

export default function CookiesPage() {
  return (
    <div className="min-h-[100svh] bg-canvas text-text-primary flex flex-col">
      <Navbar />
      <main className="flex-1 px-4 pt-24 sm:pt-28 pb-16 max-w-3xl mx-auto space-y-6 w-full">
        <Link href="/" className="font-sans text-xs font-semibold text-text-muted hover:text-brand-accent transition-colors">
          ← KEMBALI KE BERANDA
        </Link>
        <h1 className="font-sans text-3xl font-bold uppercase text-text-primary">
          Kebijakan Cookie
        </h1>
        <p className="font-sans text-xs text-text-muted">
          Terakhir diperbarui: Desember 2026 · Kaos Kami, Kota Makassar.
        </p>

        <div className="space-y-4 font-sans text-xs leading-relaxed text-text-muted">
          <section className="space-y-1.5">
            <h2 className="font-bold text-text-primary text-sm">1. Cookie &amp; Penyimpanan Esensial (Selalu Aktif)</h2>
            <p>
              Digunakan untuk menjaga sesi login aman (BetterAuth), token keamanan anti-bot (Cloudflare Turnstile), preferensi tema tampilan, dan isi keranjang belanja 3D Anda agar tidak hilang saat berpindah halaman.
            </p>
          </section>
          <section className="space-y-1.5">
            <h2 className="font-bold text-text-primary text-sm">2. Cookie Analitik (Hanya Aktif Jika Disetujui)</h2>
            <p>
              Google Analytics 4 (GA4) dan Cloudflare Web Analytics hanya dimuat apabila Anda menekan tombol <strong>&ldquo;Mengerti&rdquo;</strong> pada banner persetujuan cookie. Jika Anda memilih <strong>&ldquo;Esensial Saja&rdquo;</strong>, skrip analitik tidak dijalankan.
            </p>
          </section>
          <section className="space-y-1.5">
            <h2 className="font-bold text-text-primary text-sm">3. Mengubah Pilihan atau Menghapus Cookie</h2>
            <p>
              Anda dapat menghapus cookie/penyimpanan lokal kapan saja melalui pengaturan browser, atau menghubungi kami di{" "}
              <a href={`mailto:${SHOP_SUPPORT_EMAIL}`} className="text-text-primary underline underline-offset-2 hover:text-brand-accent">
                {SHOP_SUPPORT_EMAIL}
              </a>.
            </p>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
