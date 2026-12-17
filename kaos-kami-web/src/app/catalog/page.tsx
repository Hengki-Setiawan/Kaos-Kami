import type { Metadata } from "next";
import { CatalogClient } from "./CatalogClient";

export const metadata: Metadata = {
  title: "Katalog Produk & Kaos Siap Kirim",
  description:
    "Koleksi pakaian jadi dan kaos polos siap kirim se-Makassar. Katun combed adem dan edisi sablon terbatas. Pesan online langsung kirim.",
  alternates: {
    canonical: "/catalog",
  },
  openGraph: {
    title: "Katalog Produk & Kaos Siap Kirim | Kaos Kami Makassar",
    description:
      "Koleksi pakaian jadi dan kaos polos siap kirim se-Makassar. Katun combed adem dan edisi sablon terbatas. Pesan online langsung kirim.",
    url: "/catalog",
    type: "website",
    images: [
      {
        url: "/api/og?title=Katalog%20Produk%20%26%20Kaos%20Polos&price=Mulai%20Rp%2059.000",
        width: 1200,
        height: 630,
        alt: "Katalog Produk Kaos Kami Makassar",
      },
    ],
  },
};

export default function CatalogPage() {
  return <CatalogClient />;
}
