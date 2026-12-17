import type { Metadata } from "next";
import Link from "next/link";
import { Navbar } from "@/components/ui/Navbar";
import { Footer } from "@/components/ui/Footer";

export const metadata: Metadata = {
  title: "Kredit Aset 3D · Kaos Kami Makassar",
  description: "Atribusi model 3D dan tekstur yang dipakai di studio Kaos Kami.",
  alternates: { canonical: "/kredit" },
};

// Halaman Kredit (syarat lisensi CC-BY 4.0): nama + author + sumber + lisensi.
// Diubah dari aslinya: skala cm, optimasi GLB, material PBR ulang untuk web.
const CREDITS: Array<{ title: string; author: string; authorUrl: string; source: string; license: string; licenseUrl: string; note: string }> = [
  {
    title: "Basic T-Shirt",
    author: "MadeByYeshe",
    authorUrl: "https://sketchfab.com/MadeByYeshe",
    source: "https://sketchfab.com/3d-models/basic-t-shirt-71bdf5940b5d41b8b46628a615e9b0ed",
    license: "CC BY 4.0",
    licenseUrl: "http://creativecommons.org/licenses/by/4.0/",
    note: "Dipakai sebagai mesh kaos (tee-basic.glb). Diubah: skala cm (non-Draco sejak Sep 2026).",
  },
  {
    title: "tshirt",
    author: "aliabbas.827",
    authorUrl: "https://sketchfab.com/aliabbas.827",
    source: "https://sketchfab.com/3d-models/tshirt-8c59588602724f1d96ee60d2b43e11b0",
    license: "CC BY 4.0",
    licenseUrl: "http://creativecommons.org/licenses/by/4.0/",
    note: "Arsip cadangan (tidak dipakai aktif).",
  },
  {
    title: "Blue Hoodie",
    author: "Irevex11",
    authorUrl: "https://sketchfab.com/irevex11",
    source: "https://sketchfab.com/3d-models/blue-hoodie-7b78c56cd15e479b8ec9b18145ed0721",
    license: "CC BY 4.0",
    licenseUrl: "http://creativecommons.org/licenses/by/4.0/",
    note: "Dipakai sebagai mesh hoodie (hoodie-blue.glb). Diubah: skala cm (non-Draco sejak Sep 2026).",
  },
  {
    title: "Hoodie",
    author: "vsese",
    authorUrl: "https://sketchfab.com/veskee",
    source: "https://sketchfab.com/3d-models/hoodie-5a59576dc695462786c7b48db45f3d97",
    license: "CC BY 4.0",
    licenseUrl: "http://creativecommons.org/licenses/by/4.0/",
    note: "Arsip cadangan (tidak dipakai aktif).",
  },
  {
    title: "Sweater",
    author: "Tristen (@tristenkrause)",
    authorUrl: "https://sketchfab.com/tristenkrause",
    source: "https://sketchfab.com/3d-models/sweater-03ec2c29e4dc497080b32951f3168754",
    license: "CC BY 4.0",
    licenseUrl: "http://creativecommons.org/licenses/by/4.0/",
    note: "Dipakai sebagai mesh sweater/crewneck (sweater.glb, 20 Sep 2026). Diubah: skala cm 1:1, strip tekstur.",
  },
  {
    title: "Sweater Pack",
    author: "MadeByYeshe",
    authorUrl: "https://sketchfab.com/MadeByYeshe",
    source: "https://sketchfab.com/3d-models/sweater-pack-50fc69ff7a9a4f91ad721b44e898772d",
    license: "CC BY 4.0",
    licenseUrl: "http://creativecommons.org/licenses/by/4.0/",
    note: "Dipakai sebagai mesh lengan panjang (longsleeve.glb, ex-sweater, 20 Sep 2026). Diubah: skala cm, strip tekstur.",
  },
  {
    title: "Zip Open Hoodie Jacket",
    author: "Pieter Ferreira (@Badboy17Aiden)",
    authorUrl: "https://sketchfab.com/Badboy17Aiden",
    source: "https://sketchfab.com/3d-models/hoodie-6dca9cd855a8441881f0b324236cf325",
    license: "CC BY 4.0",
    licenseUrl: "http://creativecommons.org/licenses/by/4.0/",
    note: "Dipakai sebagai mesh jaket/slot shirt (jacket.glb — open-front zip hoodie). Diubah: solidified dua sisi, lengan A-pose konsentris & tinggi 1.8473.",
  },
  {
    title: "Fleece Jacket",
    author: "Jonathan Millhauser",
    authorUrl: "https://sketchfab.com/jonathanmillhauser",
    source: "https://sketchfab.com/3d-models/fleece-jacket-26e7c5710ca5471d9f5f977dd1499ea0",
    license: "CC BY 4.0",
    licenseUrl: "http://creativecommons.org/licenses/by/4.0/",
    note: "Arsip cadangan (dikembalikan ke Zip Open Hoodie Pieter Ferreira sesuai standar siluet jaket).",
  },
  {
    title: "Baseball Cap",
    author: "jomalon (@estebancandiani)",
    authorUrl: "https://sketchfab.com/estebancandiani",
    source: "https://sketchfab.com/3d-models/baseball-cap-75d11d363e1c4884a714a776049ea4a0",
    license: "CC BY 4.0",
    licenseUrl: "http://creativecommons.org/licenses/by/4.0/",
    note: "Dipakai sebagai mesh topi (cap.glb). Diubah: skala cm & orientasi panggung web.",
  },
  {
    title: "Male Cargo pants",
    author: "Alexander Kurmanin",
    authorUrl: "https://sketchfab.com/kurmanin",
    source: "https://sketchfab.com/3d-models/male-cargo-pants-3b54687837684dfea0552291c0ab88bc",
    license: "CC BY 4.0",
    licenseUrl: "http://creativecommons.org/licenses/by/4.0/",
    note: "Dipakai sebagai mockup pratinjau celana panjang (pants.glb, non-orderable).",
  },
  {
    title: "Female denim short",
    author: "zulfiqarhussain555",
    authorUrl: "https://sketchfab.com/zulfiqarhussain555",
    source: "https://sketchfab.com/3d-models/female-denim-short-aa7c28a908124da1aaaa4934d0f65349",
    license: "CC BY 4.0",
    licenseUrl: "http://creativecommons.org/licenses/by/4.0/",
    note: "Dipakai sebagai mockup pratinjau celana pendek (shorts.glb, non-orderable).",
  },
  {
    title: "Animated Base Character (manekin)",
    author: "Quaternius",
    authorUrl: "https://quaternius.com",
    source: "https://quaternius.com/packs/animatedbasecharacter.html",
    license: "CC0 1.0",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    note: "Manekin studio (mannequin.glb, CC0 — atribusi sukarela, tidak wajib). Diubah: skala cm, material web.",
  },
];

export default function KreditPage() {
  return (
    <div className="min-h-[100svh] bg-canvas text-text-primary flex flex-col font-sans">
      <Navbar />
      <main className="flex-1 px-5 pt-24 sm:pt-28 pb-16">
        <div className="max-w-3xl mx-auto space-y-6">
          <Link href="/" className="font-mono text-xs text-text-muted hover:text-brand-accent transition-colors">
            ← Kembali ke Beranda
          </Link>
          <h1 className="font-sans font-bold text-2xl uppercase">Kredit Aset 3D</h1>
          <p id="tentang-lisensi" className="font-mono text-xs text-text-muted leading-relaxed scroll-mt-24">
            Model 3D di bawah dipakai di mockup studio Kaos Kami di bawah lisensi
            Creative Commons Attribution 4.0 (boleh komersial, wajib atribusi),
            plus satu manekin CC0 (atribusi sukarela).
            Terima kasih untuk para pembuatnya.
          </p>
          {/* Daftar Isi sticky (CSS only — tanpa lib): anchor per kelompok aset */}
          <nav aria-label="Daftar isi Kredit Aset" className="lg:sticky lg:top-24 rounded-2xl border border-border-subtle/80 dark:border-white/10 bg-surface/75 dark:bg-black/40 backdrop-blur-xl p-4 sm:p-5 font-sans text-xs text-text-muted shadow-sm">
            <p className="font-bold text-text-primary text-[11px] uppercase tracking-wider mb-2">Daftar Isi</p>
            <ol className="space-y-1.5 list-none">
              <li><a href="#kaos" className="hover:text-brand-accent hover:underline">Kaos (T-Shirt)</a></li>
              <li><a href="#hoodie-sweater" className="hover:text-brand-accent hover:underline">Hoodie &amp; Sweater</a></li>
              <li><a href="#jaket" className="hover:text-brand-accent hover:underline">Jaket</a></li>
              <li><a href="#topi-manekin" className="hover:text-brand-accent hover:underline">Topi &amp; Manekin</a></li>
            </ol>
          </nav>
          {[
            { id: "kaos", title: "Kaos (T-Shirt)", items: CREDITS.slice(0, 2) },
            { id: "hoodie-sweater", title: "Hoodie & Sweater", items: CREDITS.slice(2, 6) },
            { id: "jaket", title: "Jaket", items: CREDITS.slice(6, 8) },
            { id: "topi-manekin", title: "Topi & Manekin", items: CREDITS.slice(8, 10) },
          ].map((g) => (
            <section key={g.id} id={g.id} className="space-y-4 scroll-mt-24">
              <h2 className="font-sans font-bold text-sm uppercase tracking-wider text-text-primary">{g.title}</h2>
              <ul className="space-y-4">
                {g.items.map((c) => (
                  <li key={c.source} className="rounded-2xl border border-border-subtle/80 dark:border-white/10 bg-surface/75 dark:bg-black/35 backdrop-blur-xl p-4 sm:p-5 space-y-1.5 shadow-xs">
                    <p className="font-bold text-sm">
                      “{c.title}” oleh{" "}
                      <a href={c.authorUrl} target="_blank" rel="noopener noreferrer" className="text-brand-accent underline">
                        {c.author}
                      </a>
                    </p>
                    <p className="font-mono text-[11px] text-text-muted">
                      Sumber:{" "}
                      <a href={c.source} target="_blank" rel="noopener noreferrer" className="underline break-all">
                        {c.source}
                      </a>
                    </p>
                    <p className="font-mono text-[11px] text-text-muted">
                      Lisensi:{" "}
                      <a href={c.licenseUrl} target="_blank" rel="noopener noreferrer" className="underline">
                        {c.license}
                      </a>{" "}
                      · {c.note}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </main>
      <Footer />
    </div>
  );
}
