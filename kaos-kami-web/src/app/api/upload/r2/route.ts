import { NextRequest, NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { sniffImageMime, uploadToR2, uploadBase64ToR2 } from "@/lib/r2";
import { getAuthenticatedUser } from "@/lib/security/authGuard";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";

const ALLOWED_IMAGE = ["image/png", "image/jpeg", "image/webp"] as const;
const MAX_BYTES = 10 * 1024 * 1024;

function safeExt(mime: string): string {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  return "jpg";
}

// Kuota harian per-user: 50 file / 200MB (best-effort anti-abuse, BUKAN
// billing-grade: backend limiter memory-per-isolate + KV fail-open —
// lihat rateLimiter.ts. Dipanggil SETELAH validasi MIME/ukuran lolos agar
// request invalid tak memakan kuota; limiter IP 10/mnt tetap jadi tameng awal.
async function checkUploadQuota(userId: string, bytes: number) {
  const count = await checkRateLimitAsync(`upload:user:${userId}:count`, 50, 86400);
  if (count.isLimited) {
    return NextResponse.json(
      { error: "Kuota upload harian habis (50 file/hari). Coba lagi besok." },
      { status: 429, headers: rateLimitHeaders(count, 50) }
    );
  }
  const mb = Math.max(1, Math.ceil(bytes / (1024 * 1024)));
  const usage = await checkRateLimitAsync(`upload:user:${userId}:mb`, 200, 86400, mb);
  if (usage.isLimited) {
    return NextResponse.json(
      { error: "Kuota 200MB/hari habis. Coba lagi besok." },
      { status: 429, headers: rateLimitHeaders(usage, 200) }
    );
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    // Wajib login — endpoint publik tanpa auth = penimbunan bucket oleh asing.
    const user = await getAuthenticatedUser().catch(() => null);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized: silakan login" }, { status: 401 });
    }
    const rl = await checkRateLimitAsync(`upload:ip:${getClientIp(req)}`, 10, 60);
    if (rl.isLimited) {
      return NextResponse.json({ error: "Terlalu banyak upload." }, { status: 429, headers: rateLimitHeaders(rl, 10) });
    }

    const contentType = req.headers.get("content-type") || "";
    const contentLength = Number(req.headers.get("content-length") || 0);
    if (Number.isFinite(contentLength) && contentLength > 20 * 1024 * 1024) {
      return NextResponse.json({ error: "File terlalu besar" }, { status: 413 });
    }

    // JSON base64 mode — validasi sama ketatnya dengan multipart.
    if (contentType.includes("application/json")) {
      const parsedBody = await req.json().catch(() => null);
      const { imageBase64, kind } =
        parsedBody && typeof parsedBody === "object" && !Array.isArray(parsedBody)
          ? (parsedBody as { imageBase64?: unknown; kind?: unknown })
          : {};
      if (typeof imageBase64 !== "string" || !imageBase64.startsWith("data:")) {
        return NextResponse.json({ error: "Missing imageBase64" }, { status: 400 });
      }
      if (imageBase64.length > 14_000_000) {
        return NextResponse.json({ error: "File >10MB" }, { status: 413 });
      }
      const mime = imageBase64.slice(5, imageBase64.indexOf(";"));
      if (!(ALLOWED_IMAGE as readonly string[]).includes(mime)) {
        return NextResponse.json({ error: `MIME ${mime || "?"} not allowed (png/jpg/webp)` }, { status: 400 });
      }
      const b64 = imageBase64.split(",")[1] || "";
      const byteLen = Buffer.byteLength(b64, "base64");
      if (byteLen > MAX_BYTES) {
        return NextResponse.json({ error: "File >10MB" }, { status: 400 });
      }
      // Magic-byte: isi harus gambar betulan (bukan script ganti baju).
      const probe = Buffer.from(b64.slice(0, 32), "base64");
      const sniffedMime = sniffImageMime(probe);
      if (!sniffedMime) {
        return NextResponse.json({ error: "Isi file bukan gambar valid" }, { status: 400 });
      }
      const overQuota = await checkUploadQuota(user.id, byteLen);
      if (overQuota) return overQuota;
      // Key SELALU dari server (user-scoped) — client tidak boleh menentukan path.
      // kind "master" (ekspor 300 DPI studio) DIKUNCI staf produksi/admin:
      // CUSTOMER yang meminta kind=master DIPAKSA ke uploads/ (fail-safe
      // downgrade, bukan 403 — upload tetap jalan, aset tak masuk area master).
      const canWriteMaster = ["ADMIN", "SUPER_ADMIN", "PRODUCTION_STAFF"].includes(user.role);
      const prefix = kind === "master" && canWriteMaster ? `masters/${user.id}` : `uploads/${user.id}`;
      const r2Key = `${prefix}/${Date.now()}-${nanoid(8)}.${safeExt(sniffedMime)}`;
      const result = await uploadToR2(r2Key, Buffer.from(b64, "base64"), sniffedMime);
      if (!result.success) {
        return NextResponse.json({ error: result.error }, { status: 500 });
      }
      return NextResponse.json({ success: true, url: result.url, key: result.key });
    }

    // Multipart form-data mode
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "Missing file" }, { status: 400 });
    }

    // Validate MIME — SVG ditolak (bisa sisipkan script/XSS saat diserve publik).
    if (!(ALLOWED_IMAGE as readonly string[]).includes(file.type)) {
      return NextResponse.json({ error: `MIME ${file.type} not allowed (png/jpg/webp)` }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: "File >10MB" }, { status: 400 });
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    const sniffedMime = sniffImageMime(buffer.subarray(0, 32));
    if (!sniffedMime) {
      return NextResponse.json({ error: "Isi file bukan gambar valid" }, { status: 400 });
    }
    const key = `uploads/${user.id}/${Date.now()}-${nanoid(8)}.${safeExt(sniffedMime)}`;
    const overQuota = await checkUploadQuota(user.id, buffer.byteLength);
    if (overQuota) return overQuota;
    // TANPA sharp (Sep 2026): resize/kompres WAJIB di browser SEBELUM upload
    // via compressImageClient (preview max 1200px / master max 3000px, format
    // adaptif webp/png/jpeg) — pemanggil: CustomizerDrawer,
    // imageEditPipeline.uploadMasterDataUrlToR2, gangExport. Server hanya
    // validasi (MIME/magic-byte/10MB) + teruskan bytes apa adanya agar Worker
    // tetap lean (<1.2MB, jauh dari limit 3MB Cloudflare) dan tanpa dependensi
    // native. MIME pakai hasil sniff magic-byte agar Header & ekstensi jujur.
    const result = await uploadToR2(key, buffer, sniffedMime);

    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 500 });
    }

    return NextResponse.json({ success: true, url: result.url, key: result.key });
  } catch (e: any) {
    console.error("R2 upload error", e);
    return NextResponse.json({ error: e?.message || "Upload failed" }, { status: 500 });
  }
}
