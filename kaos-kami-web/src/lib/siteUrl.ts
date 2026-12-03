// URL situs kanonis. Fail-closed di production bila env hilang (jangan bocorkan
// localhost ke invoice/WA pelanggan).
export function siteUrl(): string {
  if (typeof window !== "undefined" && window.location.origin) {
    return window.location.origin;
  }
  const v = (process.env.NEXT_PUBLIC_SITE_URL || "").trim();
  // Di dev (`next dev`), hormati localhost / NEXT_PUBLIC_SITE_URL agar redirect/invoiceUrl
  // tidak melompat ke produksi hanya karena CLOUDFLARE_ACCOUNT_ID terpasang di .env.local.
  if (process.env.NODE_ENV !== "production") {
    return (v || "http://localhost:3000").replace(/\/+$/, "");
  }
  if (v && !v.includes("localhost")) return v.replace(/\/+$/, "");
  return "https://kaoskami.biz.id";
}
