import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * Cloudflare R2 Storage — Zero Egress
 * Bucket: kaos-kami-assets (APAC) | Public: https://pub-5746f36a46904edc8425ecd721b0bfdc.r2.dev
 * Prioritas #1: R2 Workers Binding (`R2_ASSETS` / `R2_BACKUPS`, 0 subrequest fetch).
 * Fallback #2: Cloudflare REST API via CLOUDFLARE_API_TOKEN (untuk Node / lokal dev).
 */
interface R2BucketLike {
  put(key: string, value: ArrayBuffer | Uint8Array | string, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  delete(keys: string | string[]): Promise<void>;
}

function getR2BucketBinding(bucketName: string): R2BucketLike | null {
  try {
    const getCtx = getCloudflareContext as unknown as (o?: { async: false }) => {
      env: Record<string, unknown>;
    };
    const env = getCtx({ async: false })?.env;
    if (!env) return null;
    const backupName = process.env.R2_BACKUP_BUCKET_NAME || "kaos-kami-backups";
    const assetsName = process.env.R2_BUCKET_NAME || "kaos-kami-assets";
    if (bucketName === backupName && env.R2_BACKUPS && typeof (env.R2_BACKUPS as R2BucketLike).put === "function") {
      return env.R2_BACKUPS as R2BucketLike;
    }
    if (bucketName === assetsName && env.R2_ASSETS && typeof (env.R2_ASSETS as R2BucketLike).put === "function") {
      return env.R2_ASSETS as R2BucketLike;
    }
  } catch {
    // Di luar Cloudflare Workers request scope (Node/test) — fallback REST API.
  }
  return null;
}

function getR2Env() {
  return {
    bucket: process.env.R2_BUCKET_NAME || "kaos-kami-assets",
    publicUrl: process.env.R2_PUBLIC_URL || "",
    accountId: process.env.CLOUDFLARE_ACCOUNT_ID || "",
    token: process.env.CLOUDFLARE_API_TOKEN || "",
  };
}

export function getR2PublicUrl(key: string): string {
  // Tanpa R2_PUBLIC_URL, URL publik tidak bisa dibentuk — return key mentah agar
  // caller sadar (jangan karang domain publik).
  const { publicUrl } = getR2Env();
  if (!publicUrl) return key.replace(/^\/+/, "");
  const cleanKey = key.replace(/^\/+/, "");
  return `${publicUrl.replace(/\/+$/, "")}/${cleanKey}`;
}

export async function uploadToR2(
  key: string,
  body: Buffer | Uint8Array | string,
  contentType: string = "application/octet-stream",
  bucketOverride?: string
): Promise<{ success: boolean; url: string; key: string; error?: string }> {
  const { bucket: defaultBucket, accountId, token } = getR2Env();

  // B1-3: backup (PII) WAJIB ke bucket privat terpisah, JANGAN ke bucket aset publik.
  const bucket = bucketOverride || defaultBucket;
  if (bucketOverride && defaultBucket && bucketOverride === defaultBucket) {
    console.error("[r2] tolak upload: bucket backup sama dengan bucket aset publik");
    return {
      success: false,
      url: "",
      key,
      error: "Konfigurasi bucket backup tidak aman (sama dengan bucket publik)",
    };
  }
  const cleanKey = key.replace(/^\/+/, "");

  // Fast-path #1: Workers R2 Binding (0 HTTP subrequest, langsung ke R2).
  const binding = getR2BucketBinding(bucket);
  if (binding) {
    try {
      const buffer = typeof body === "string" ? Buffer.from(body) : Buffer.from(body);
      await binding.put(cleanKey, buffer, { httpMetadata: { contentType } });
      return { success: true, url: bucketOverride ? "" : getR2PublicUrl(cleanKey), key: cleanKey };
    } catch (e: any) {
      console.warn("[r2] binding put gagal, fallback REST:", e?.message);
    }
  }

  if (!token || !accountId) {
    // Jangan bocorkan detail misconfig ke client — log rinci server-side saja.
    console.error("[r2] misconfig: CLOUDFLARE_API_TOKEN/ACCOUNT_ID hilang");
    return { success: false, url: "", key, error: "Layanan upload gangguan" };
  }
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/${bucket}/objects/${encodeURIComponent(cleanKey).replace(/%2F/g, "/")}`;

  try {
    const buffer = typeof body === "string" ? Buffer.from(body) : Buffer.from(body);
    const res = await fetch(url, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": contentType,
      },
      body: buffer as any,
      // Upload 4-10MB bisa lambat; batasi agar request tidak menggantung.
      signal: AbortSignal.timeout(25000),
    });

    const data: any = await res.json().catch(() => ({}));

    if (!res.ok || data.success === false) {
      return {
        success: false,
        url: "",
        key: cleanKey,
        error: data.errors?.[0]?.message || `R2 upload failed ${res.status}`,
      };
    }

    // Bucket privat (backup): tak ada URL publik — panggil pakai key via API.
    return { success: true, url: bucketOverride ? "" : getR2PublicUrl(cleanKey), key: cleanKey };
  } catch (e: any) {
    return { success: false, url: "", key: cleanKey, error: e?.message || "R2 upload exception" };
  }
}

export async function uploadBase64ToR2(
  base64DataUrl: string,
  key: string
): Promise<{ success: boolean; url: string; key: string; error?: string }> {
  try {
    const match = base64DataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      return { success: false, url: "", key, error: "Invalid base64 dataURL" };
    }
    const declaredType = match[1]!.toLowerCase();
    const buffer = Buffer.from(match[2]!, "base64");
    const sniffed = sniffImageMime(buffer.subarray(0, 32));
    if (
      !sniffed ||
      !["image/png", "image/jpeg", "image/webp"].includes(declaredType)
    ) {
      return {
        success: false,
        url: "",
        key,
        error: "Hanya file gambar PNG, JPEG, atau WebP yang diizinkan",
      };
    }
    return await uploadToR2(key, buffer, sniffed);
  } catch (e: any) {
    return { success: false, url: "", key, error: e?.message };
  }
}

export async function deleteFromR2(key: string) {
  const { bucket, accountId, token } = getR2Env();
  const cleanKey = key.replace(/^\/+/, "");
  if (!cleanKey) return { success: false, error: "Empty key" };

  const binding = getR2BucketBinding(bucket);
  if (binding) {
    try {
      await binding.delete(cleanKey);
      return { success: true };
    } catch (e: any) {
      console.warn("[r2] binding delete gagal, fallback REST:", e?.message);
    }
  }

  if (!token || !accountId) {
    console.error("[r2] misconfig: token/account hilang (delete)");
    return { success: false, error: "Layanan upload gangguan" };
  }
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/${bucket}/objects/${encodeURIComponent(cleanKey).replace(/%2F/g, "/")}`;
  try {
    const res = await fetch(url, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15000),
    });
    const data: any = await res.json().catch(() => ({}));
    return { success: res.ok && data.success !== false, error: data.errors?.[0]?.message };
  } catch (e: any) {
    return { success: false, error: e?.message };
  }
}

/**
 * List objek R2 per prefix (dipakai CMS lookbook + galeri publik).
 *
 * Cloudflare API mengembalikan `result` sebagai ARRAY (bukan
 * `{ objects: [...] }`) dan memakai cursor di `result_info`. Bentuk lama di
 * sini membuat daftar lookbook SELALU kosong walau bucket berisi file.
 * Maks 5 halaman × 1000 objek agar tidak menahan Worker terlalu lama.
 */
export async function listR2Objects(
  prefix: string
): Promise<{ success: boolean; keys: string[]; error?: string }> {
  const { bucket, accountId, token } = getR2Env();
  if (!token || !accountId) {
    console.error("[r2] misconfig: token/account hilang (list)");
    return { success: false, keys: [], error: "Layanan upload gangguan" };
  }
  try {
    const keys: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 5; page++) {
      const qs = new URLSearchParams({ prefix, per_page: "1000" });
      if (cursor) qs.set("cursor", cursor);
      const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/${bucket}/objects?${qs.toString()}`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10000),
      });
      const data: any = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        return { success: false, keys: [], error: data.errors?.[0]?.message || `R2 list failed ${res.status}` };
      }
      const objs = Array.isArray(data.result)
        ? data.result
        : Array.isArray(data.result?.objects)
          ? data.result.objects
          : [];
      for (const o of objs) {
        const key = String(o?.key || "");
        if (key && !key.endsWith("/")) keys.push(key);
      }
      const next = data.result_info?.is_truncated ? data.result_info?.cursor : null;
      if (!next) break;
      cursor = String(next);
    }
    return { success: true, keys };
  } catch (e: any) {
    return { success: false, keys: [], error: e?.message };
  }
}

/**
 * Verifikasi magic-byte gambar (JANGAN percaya ekstensi/MIME saja):
 * PNG 89 50 4E 47 · JPEG FF D8 FF · WEBP "RIFF....WEBP".
 */
export function sniffImageMime(buffer: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | null {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return "image/png";
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (
    buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
    buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50
  )
    return "image/webp";
  return null;
}

function keyFromR2Url(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("https://")) return null;
  try {
    const parsed = new URL(trimmed);
    const configuredOrigin = process.env.R2_PUBLIC_URL
      ? new URL(process.env.R2_PUBLIC_URL).origin
      : null;
    const isAllowedHost = configuredOrigin
      ? parsed.origin === configuredOrigin
      : parsed.hostname.endsWith(".r2.dev");
    if (!isAllowedHost) return null;
    const key = parsed.pathname.replace(/^\/+/, "").trim();
    if (!key || key.includes("..") || key.includes("\\")) return null;
    const allowedPrefix = /^(uploads|masters|decals|previews)\//i.test(key);
    return allowedPrefix ? key : null;
  } catch {
    return null;
  }
}

/** Ekstrak semua key objek R2 dari baris Design (decals, preview, dan string/JSON-map masterAssetUrl). */
export function extractR2KeysFromDesign(design: {
  decals?: unknown;
  previewImageFrontUrl?: string | null;
  previewImageBackUrl?: string | null;
  previewImage360Url?: string | null;
  masterAssetUrl?: string | null;
}): string[] {
  const keys = new Set<string>();
  try {
    const decals =
      typeof design.decals === "string"
        ? JSON.parse(design.decals || "[]")
        : Array.isArray(design.decals)
          ? design.decals
          : [];
    if (Array.isArray(decals)) {
      for (const d of decals) {
        const k = (typeof d?.r2Key === "string" && d.r2Key) || keyFromR2Url(d?.url);
        if (k) keys.add(k);
      }
    }
  } catch {}

  for (const preview of [design.previewImageFrontUrl, design.previewImageBackUrl, design.previewImage360Url]) {
    const k = keyFromR2Url(preview);
    if (k) keys.add(k);
  }

  if (typeof design.masterAssetUrl === "string" && design.masterAssetUrl.trim()) {
    const trimmed = design.masterAssetUrl.trim();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          for (const val of Object.values(parsed)) {
            const url = typeof val === "string" ? val : (val as any)?.url;
            const k = keyFromR2Url(url);
            if (k) keys.add(k);
          }
        }
      } catch {}
    } else {
      const direct = keyFromR2Url(trimmed);
      if (direct) keys.add(direct);
    }
  }

  return Array.from(keys);
}
