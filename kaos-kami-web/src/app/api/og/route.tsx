import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";

export const runtime = "nodejs";

/**
 * GET /api/og?title=...&subtitle=...&price=...
 * Dynamic WhatsApp & Social Media OpenGraph card generator (Satori via next/og).
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const title = (searchParams.get("title") || "Kaos Kami 3D Studio").slice(0, 64);
    const subtitle = (
      searchParams.get("subtitle") ||
      "Sablon DTF Satuan Tanpa Minimal Order • Cotton Combed 24s Makassar"
    ).slice(0, 110);
    const price = (searchParams.get("price") || "Mulai Rp 59.000").slice(0, 32);

    return new ImageResponse(
      (
        <div
          style={{
            width: "1200px",
            height: "630px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "64px",
            background: "linear-gradient(135deg, #0b0c10 0%, #161b26 60%, #1e293b 100%)",
            color: "#f8fafc",
            fontFamily: "sans-serif",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "12px",
                padding: "10px 20px",
                borderRadius: "999px",
                background: "rgba(37, 99, 235, 0.2)",
                border: "1px solid rgba(59, 130, 246, 0.5)",
                fontSize: "20px",
                fontWeight: 700,
                color: "#93c5fd",
              }}
            >
              KAOS KAMI • MAKASSAR
            </div>
            <div
              style={{
                fontSize: "22px",
                fontWeight: 700,
                color: "#34d399",
              }}
            >
              {price}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
            <div style={{ fontSize: "58px", fontWeight: 800, lineHeight: 1.1 }}>{title}</div>
            <div style={{ fontSize: "26px", color: "#cbd5e1", lineHeight: 1.35 }}>{subtitle}</div>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              borderTop: "1px solid rgba(255,255,255,0.12)",
              paddingTop: "24px",
              fontSize: "20px",
              color: "#94a3b8",
            }}
          >
            <span>kaoskami.biz.id • Area Sablon DTF Maks 35 cm</span>
            <span>300 DPI • Kirim Seluruh Indonesia</span>
          </div>
        </div>
      ),
      { width: 1200, height: 630 }
    );
  } catch {
    return new Response("OG render failed", { status: 500 });
  }
}
