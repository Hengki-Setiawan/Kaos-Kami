import type { Metadata } from "next";
import StudioClientLoader from "./StudioClientLoader";

// P0 bundle: chunk 3D (three/fiber/drei via CanvasStage) hanya diunduh saat
// /studio dibuka — loader adalah Client Component berisi dynamic(ssr:false),
// halaman ini tetap Server Component (metadata).

export const metadata: Metadata = {
  title: "Studio 3D Kustom Sablon DTF",
  description:
    "Desain kaos, hoodie & crewneck dalam 3D real-time: upload desain, atur posisi skala cm presisi, cek kualitas DPI, dan pesan langsung dari workshop Makassar.",
  alternates: { canonical: "/studio" },
  openGraph: {
    title: "Studio 3D Kustom Sablon DTF | Kaos Kami Makassar",
    description:
      "Desain kaos, hoodie & crewneck dalam 3D real-time dengan kalibrasi sablon DTF maks 35 cm.",
    url: "/studio",
    type: "website",
    images: [
      {
        url: "/api/og?title=Studio%203D%20Kustom%20Sablon%20DTF&price=Mulai%20Rp%2059.000",
        width: 1200,
        height: 630,
        alt: "Kaos Kami Studio 3D Sablon DTF",
      },
    ],
  },
};

export default function StudioPage() {
  return <StudioClientLoader />;
}
