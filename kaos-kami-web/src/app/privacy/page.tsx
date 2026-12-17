import Link from "next/link";
import { Navbar } from "@/components/ui/Navbar";
import { Footer } from "@/components/ui/Footer";
import { SHOP_WHATSAPP, SHOP_SUPPORT_EMAIL } from "@/lib/shop";

export const metadata = {
  title: "Kebijakan Privasi · Kaos Kami Makassar",
  description: "Kebijakan privasi platform sablon DTF Kaos Kami.",
  alternates: { canonical: "/privacy" },
};

const UPDATED = "Desember 2026";

export default function PrivacyPage() {
  return (
    <div className="min-h-[100svh] bg-canvas text-text-primary flex flex-col">
      <Navbar />
      <main className="flex-1 px-4 pt-24 sm:pt-28 pb-16 max-w-3xl mx-auto space-y-6 w-full">
      <Link href="/" className="font-sans text-xs font-semibold text-text-muted hover:text-brand-accent transition-colors">
        ← KEMBALI KE BERANDA
      </Link>
      <h1 className="font-sans text-3xl font-bold uppercase text-text-primary">
        Kebijakan Privasi
      </h1>
      <p className="font-sans text-xs text-text-muted tabular-nums">
        Terakhir diperbarui: {UPDATED} · Kaos Kami, Kota Makassar.
      </p>
      {/* Daftar Isi sticky (CSS only — tanpa lib): anchor per seksi */}
      <nav aria-label="Daftar isi Kebijakan Privasi" className="lg:sticky lg:top-24 rounded-2xl border border-border-subtle/80 dark:border-white/10 bg-surface/75 dark:bg-black/40 backdrop-blur-xl p-4 sm:p-5 font-sans text-xs text-text-muted shadow-sm">
        <p className="font-bold text-text-primary text-[11px] uppercase tracking-wider mb-2">Daftar Isi</p>
        <ol className="space-y-1.5 list-none">
          <li><a href="#data-dikumpulkan" className="hover:text-brand-accent hover:underline">1. Data yang kami kumpulkan</a></li>
          <li><a href="#penggunaan-data" className="hover:text-brand-accent hover:underline">2. Penggunaan data</a></li>
          <li><a href="#penyimpanan-keamanan" className="hover:text-brand-accent hover:underline">3. Penyimpanan &amp; keamanan</a></li>
          <li><a href="#hak-anda" className="hover:text-brand-accent hover:underline">4. Hak Anda &amp; Hapus Akun</a></li>
          <li><a href="#cookie-sdk" className="hover:text-brand-accent hover:underline">5. Cookie &amp; Layanan Pihak Ketiga</a></li>
          <li><a href="#batas-usia" className="hover:text-brand-accent hover:underline">6. Batas Usia &amp; Berhenti Berlangganan</a></li>
        </ol>
      </nav>
      <div className="space-y-4 font-sans text-xs leading-relaxed text-text-muted">
        <section id="data-dikumpulkan" className="space-y-1.5 scroll-mt-24">
          <h2 className="font-bold text-text-primary text-sm">1. Data yang kami kumpulkan</h2>
          <p>
            Nama penerima, nomor WhatsApp, alamat pengiriman, dan foto/desain yang Anda
            unggah untuk keperluan produksi sablon DTF. Aplikasi mobile dapat meminta akses
            kamera, galeri, notifikasi, dan biometrik (sidik jari/Face ID), hanya untuk
            fungsi yang Anda minta (upload logo, pelacakan pesanan, kunci admin).
          </p>
        </section>
        <section id="penggunaan-data" className="space-y-1.5 scroll-mt-24">
          <h2 className="font-bold text-text-primary text-sm">2. Penggunaan data</h2>
          <p>
            Data dipakai untuk memproses pesanan, notifikasi status produksi via WhatsApp,
            dan peningkatan layanan. Kami tidak menjual data Anda kepada pihak ketiga.
            Pembayaran diproses secara aman oleh iPaymu Payment Gateway (QRIS Nasional & Bank Transfer); kami tidak menyimpan data keuangan sensitif Anda.
          </p>
        </section>
        <section id="penyimpanan-keamanan" className="space-y-1.5 scroll-mt-24">
          <h2 className="font-bold text-text-primary text-sm">3. Penyimpanan & keamanan</h2>
          <p>
            Data tersimpan di database Turso (edge) dan aset di Cloudflare R2. Invoice
            publik hanya menampilkan status, sedangkan data pribadi (telepon, email, alamat)
            disamarkan untuk non-pemilik pesanan.
          </p>
        </section>
        <section id="hak-anda" className="space-y-1.5 scroll-mt-24">
          <h2 className="font-bold text-text-primary text-sm">4. Hak Anda</h2>
          <p>
            Anda dapat meminta salinan atau perbaikan data melalui WhatsApp{" "}
            <span className="text-text-primary">{SHOP_WHATSAPP}</span> atau email{" "}
            <a href={`mailto:${SHOP_SUPPORT_EMAIL}`} className="text-text-primary underline underline-offset-2 hover:text-brand-accent">
              {SHOP_SUPPORT_EMAIL}
            </a>{" "}
            (Workshop Kaos Kami, Makassar). Penghapusan akun bisa dilakukan sendiri di{" "}
            <strong>Dasbor → Profil → Hapus Akun</strong> (konfirmasi ketik HAPUS). Sistem mencabut semua sesi dan menganonimkan nama, email, telepon, alamat lengkap, catatan pesanan, chat, keluhan, ulasan, serta data rekening refund. Riwayat transaksi tetap disimpan tanpa identitas untuk kewajiban pembukuan dan pajak.
          </p>
        </section>
        <section id="cookie-sdk" className="space-y-1.5 scroll-mt-24">
          <h2 className="font-bold text-text-primary text-sm">5. Cookie &amp; Layanan Pihak Ketiga</h2>
          <p>
            Kami memakai penyimpanan esensial untuk sesi login (BetterAuth), keamanan anti-bot (Cloudflare Turnstile), dan keranjang 3D. Analitik (Google Analytics 4 &amp; Cloudflare Web Analytics) hanya dimuat setelah Anda menyetujui banner cookie. Integrasi pihak ketiga meliputi Google OAuth, iPaymu (pembayaran), Fonnte (notifikasi pesanan WhatsApp), Resend/Brevo (email transaksional), Firebase Cloud Messaging (notifikasi aplikasi), Turso (database), Cloudflare R2 (penyimpanan desain), dan OpenStreetMap/Leaflet (peta pengiriman). Lihat{" "}
            <Link href="/cookies" className="text-text-primary underline underline-offset-2 hover:text-brand-accent">
              Kebijakan Cookie
            </Link>.
          </p>
        </section>
        <section id="batas-usia" className="space-y-1.5 scroll-mt-24">
          <h2 className="font-bold text-text-primary text-sm">6. Batas Usia &amp; Berhenti Berlangganan (Opt-Out)</h2>
          <p>
            Layanan Kaos Kami ditujukan bagi pengguna berusia minimal <strong>18 tahun</strong> (atau di bawah pengawasan dan persetujuan orang tua/wali yang sah). Anda dapat menonaktifkan notifikasi promosi/pemasaran kapan saja melalui <strong>Dasbor → Profil → Preferensi Notifikasi</strong> atau mengirim permintaan ke{" "}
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
