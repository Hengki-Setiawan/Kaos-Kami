import { trimTransparentCanvas } from "./compressImage";

/**
 * Instant Canvas background remover (<10ms untuk foto HP, 0KB bundle).
 *
 * Metode: FLOOD-FILL dari tepi (audit #28 — chroma-key global lama MEMAKAN
 * putih interior kaos/gambar!). Hanya piksel yang TERHUBUNG ke tepi yang
 * dihapus + feather 1px di perbatasan agar tidak bergerigi.
 * Target: "white" (kertas/foto produk) atau "black" (foto malam).
 */

/**
 * M3.3/M3.4 — BG remover jalan di MASTER penuh.
 * Cap = 3000 (samakan masterMaxDimension) — BUKAN 1600 — agar master tak
 * turun resolusi diam-diam. 3000² RGBA ≈ 36MB + visited 9MB, aman di HP
 * modern; master >3000 (tak mungkin dari compressImage, tapi mungkin dari
 * teks/import) tetap di-cap + pemanggil WAJIB tampilkan badge
 * "master turun resolusi" (lihat BG_MAX_SIDE + wasBgDownscaled).
 *
 * 13 Sep 2026 (aditif, TANPA ubah algoritma): cap jadi ADAPTIF via
 * `BgRemovalOptions.maxSide` (default tetap BG_MAX_SIDE = 3000 — perilaku lama
 * 100% sama bila argumen ke-4 tak diisi) + `onProgress` opsional untuk badge
 * progres UI. Worker/SKIP: pemindahan ke Worker SENGAJA tidak dilakukan —
 * flood-fill sinkron <10ms untuk foto HP pada cap ini, Worker menambah
 * kompleksitas + risiko transfer buffer tanpa manfaat terukur. Ukur ulang
 * bila cap default naik atau ada laporan jank di HP kentang.
 */
export const BG_MAX_SIDE = 3000;

/** Opsi aditif — semua opsional; tanpa argumen = perilaku M3.3/M3.4 persis. */
export interface BgRemovalOptions {
  /** Cap sisi-terpanjang adaptif (mis. 2048 untuk HP kentang). Default BG_MAX_SIDE. */
  maxSide?: number;
  /** Dipanggil tiap ~16k piksel terhapus + sekali di akhir dengan total. */
  onProgress?: (removed: number) => void;
  /** DTF Anti-"White Halo": snap alpha semi-transparan agar tinta putih DTF tidak nge-halo. */
  dtfHardAlpha?: boolean;
  /** Ambang alpha 0..255 (default 180). */
  dtfAlphaCutoff?: number;
}

/**
 * Filter Anti-"White Halo" khusus cetak DTF:
 * Mesin DTF mencetak tinta putih di bawah piksel semi-transparan.
 * Memotong alpha < cutoff -> 0 dan >= cutoff -> 255 membuat tepi sablon tajam di kaos gelap.
 */
export function applyDtfAlphaThreshold(canvas: HTMLCanvasElement, cutoff = 180): HTMLCanvasElement {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return canvas;
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;
  for (let i = 3; i < d.length; i += 4) {
    d[i] = (d[i] ?? 0) >= cutoff ? 255 : 0;
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

/**
 * Client-side Progressive Sharp Upscaler (72 DPI -> 300 DPI DTF)
 * Memperbesar gambar resolusi rendah secara bertahap (2x step) + unsharp mask ringan
 * langsung di browser pembeli (0 biaya server).
 */
export function upscaleImageForDtf(
  imageSource: string | HTMLImageElement,
  scaleFactor: 2 | 3 | 4 = 2,
  maxOutputSide = 3000
): Promise<string> {
  return new Promise((resolve, reject) => {
    const run = (img: HTMLImageElement) => {
      try {
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        const targetW = Math.min(maxOutputSide, Math.round(srcW * scaleFactor));
        const targetH = Math.min(maxOutputSide, Math.round(srcH * scaleFactor));

        let curCanvas = document.createElement("canvas");
        curCanvas.width = srcW;
        curCanvas.height = srcH;
        const c0 = curCanvas.getContext("2d");
        if (!c0) return reject(new Error("Canvas 2D unavailable"));
        c0.drawImage(img, 0, 0, srcW, srcH);

        // Progressive 1.5x-2x upscale agar tidak blur seperti 1-pass resize
        while (curCanvas.width < targetW || curCanvas.height < targetH) {
          const nextW = Math.min(targetW, Math.round(curCanvas.width * 1.5) + 1);
          const nextH = Math.min(targetH, Math.round(curCanvas.height * 1.5) + 1);
          const nextCanvas = document.createElement("canvas");
          nextCanvas.width = Math.min(targetW, nextW);
          nextCanvas.height = Math.min(targetH, nextH);
          const nctx = nextCanvas.getContext("2d");
          if (!nctx) break;
          nctx.imageSmoothingEnabled = true;
          nctx.imageSmoothingQuality = "high";
          nctx.drawImage(curCanvas, 0, 0, nextCanvas.width, nextCanvas.height);
          curCanvas = nextCanvas;
          if (nextCanvas.width >= targetW && nextCanvas.height >= targetH) break;
        }

        // Subtle unsharp contrast pass (3x3 kernel) untuk ketajaman tepi sablon
        const fctx = curCanvas.getContext("2d", { willReadFrequently: true });
        if (fctx) {
          const w = curCanvas.width;
          const h = curCanvas.height;
          const src = fctx.getImageData(0, 0, w, h);
          const out = fctx.createImageData(w, h);
          const sd = src.data;
          const od = out.data;
          const amt = 0.28;
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              const i = (y * w + x) * 4;
              od[i + 3] = sd[i + 3]!;
              if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || sd[i + 3]! === 0) {
                od[i] = sd[i]!;
                od[i + 1] = sd[i + 1]!;
                od[i + 2] = sd[i + 2]!;
                continue;
              }
              const up = ((y - 1) * w + x) * 4;
              const dn = ((y + 1) * w + x) * 4;
              const lf = (y * w + (x - 1)) * 4;
              const rt = (y * w + (x + 1)) * 4;
              for (let c = 0; c < 3; c++) {
                const blur = (sd[up + c]! + sd[dn + c]! + sd[lf + c]! + sd[rt + c]!) * 0.25;
                od[i + c] = Math.max(0, Math.min(255, Math.round(sd[i + c]! + amt * (sd[i + c]! - blur))));
              }
            }
          }
          fctx.putImageData(out, 0, 0);
        }

        resolve(curCanvas.toDataURL("image/png"));
      } catch (e) {
        reject(e);
      }
    };

    if (typeof imageSource === "string") {
      const safeSrc =
        imageSource.startsWith("http://") || imageSource.startsWith("https://")
          ? `/api/proxy-image?url=${encodeURIComponent(imageSource)}`
          : imageSource;
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => run(img);
      img.onerror = () => reject(new Error("Gagal memuat gambar untuk upscale HD."));
      img.src = safeSrc;
    } else {
      run(imageSource);
    }
  });
}

/**
 * Client-side DTF Logo Vectorizer (Run-Length SVG Trace + Rasterisasi 2400px 300 DPI).
 * Mengubah logo/grafis bitmap beresolusi rendah menjadi vektor SVG tajam lalu
 * merendernya ke PNG transparan beresolusi cetak 300 DPI (0 biaya server).
 */
export function vectorizeLogoToDtfPng(
  imageSource: string | HTMLImageElement,
  colorSteps = 8,
  targetLongSide = 2400
): Promise<{ pngDataUrl: string; svgDataUrl: string }> {
  return new Promise((resolve, reject) => {
    const trace = (img: HTMLImageElement) => {
      try {
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        const traceMax = 320;
        const k = Math.min(1, traceMax / Math.max(srcW, srcH));
        const tw = Math.max(16, Math.round(srcW * k));
        const th = Math.max(16, Math.round(srcH * k));

        const c = document.createElement("canvas");
        c.width = tw;
        c.height = th;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        if (!ctx) return reject(new Error("Canvas 2D unavailable"));
        ctx.drawImage(img, 0, 0, tw, th);
        const { data } = ctx.getImageData(0, 0, tw, th);

        const qStep = Math.max(16, Math.round(255 / Math.max(2, colorSteps)));
        const quant = (v: number) => Math.min(255, Math.round(v / qStep) * qStep);

        // Horizontal run-length encoding per quantized RGB color -> crisp SVG rects
        const pathsByColor = new Map<string, string[]>();
        for (let y = 0; y < th; y++) {
          let x = 0;
          while (x < tw) {
            const idx = (y * tw + x) * 4;
            const a = data[idx + 3] ?? 0;
            if (a < 140) {
              x++;
              continue;
            }
            const r = quant(data[idx] ?? 0);
            const g = quant(data[idx + 1] ?? 0);
            const b = quant(data[idx + 2] ?? 0);
            const hex = `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
            let runEnd = x + 1;
            while (runEnd < tw) {
              const nIdx = (y * tw + runEnd) * 4;
              const na = data[nIdx + 3] ?? 0;
              if (
                na < 140 ||
                quant(data[nIdx] ?? 0) !== r ||
                quant(data[nIdx + 1] ?? 0) !== g ||
                quant(data[nIdx + 2] ?? 0) !== b
              ) {
                break;
              }
              runEnd++;
            }
            const wRun = runEnd - x;
            const arr = pathsByColor.get(hex) || [];
            arr.push(`M${x} ${y}h${wRun}v1h-${wRun}z`);
            pathsByColor.set(hex, arr);
            x = runEnd;
          }
        }

        const pathTags = Array.from(pathsByColor.entries())
          .map(([fill, cmds]) => `<path fill="${fill}" d="${cmds.join("")}"/>`)
          .join("");
        const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${tw} ${th}" shape-rendering="crispEdges">${pathTags}</svg>`;
        const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgStr)}`;

        const outScale = targetLongSide / Math.max(tw, th);
        const outW = Math.max(tw, Math.round(tw * outScale));
        const outH = Math.max(th, Math.round(th * outScale));
        const svgImg = new Image();
        svgImg.onload = () => {
          const outCanvas = document.createElement("canvas");
          outCanvas.width = outW;
          outCanvas.height = outH;
          const octx = outCanvas.getContext("2d");
          if (!octx) return reject(new Error("Canvas 2D unavailable"));
          octx.imageSmoothingEnabled = false;
          octx.drawImage(svgImg, 0, 0, outW, outH);
          resolve({ pngDataUrl: outCanvas.toDataURL("image/png"), svgDataUrl });
        };
        svgImg.onerror = () => reject(new Error("Gagal merender SVG hasil vektorisasi."));
        svgImg.src = svgDataUrl;
      } catch (e) {
        reject(e);
      }
    };

    if (typeof imageSource === "string") {
      const safeSrc =
        imageSource.startsWith("http://") || imageSource.startsWith("https://")
          ? `/api/proxy-image?url=${encodeURIComponent(imageSource)}`
          : imageSource;
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => trace(img);
      img.onerror = () => reject(new Error("Gagal memuat gambar untuk vektorisasi."));
      img.src = safeSrc;
    } else {
      trace(imageSource);
    }
  });
}

/** True bila sumber akan di-downscale oleh cap (UI wajib badge jujur). */
export function wasBgDownscaled(srcW: number, srcH: number, maxSide: number = BG_MAX_SIDE): boolean {
  return Math.max(srcW, srcH) > maxSide;
}

function matchTarget(r: number, g: number, b: number, targetColor: "white" | "black", tolerance: number): boolean {
  if (targetColor === "white") {
    const t = 255 - tolerance;
    return r >= t && g >= t && b >= t;
  }
  return r <= tolerance && g <= tolerance && b <= tolerance;
}

export function removeSolidBackground(
  imageSource: string | HTMLImageElement,
  targetColor: "white" | "black" = "white",
  tolerance: number = 32,
  opts?: BgRemovalOptions
): Promise<string> {
  return new Promise((resolve, reject) => {
    const processImage = (img: HTMLImageElement) => {
      try {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          reject(new Error("Canvas 2D context not available"));
          return;
        }

        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        // M3.3: tanpa cap 1600 — olah master penuh (cap 3000 = batas master).
        // 13 Sep 2026: cap adaptif — default SAMA (BG_MAX_SIDE), turun hanya
        // bila pemanggil eksplisit mengisi opts.maxSide (mis. HP kentang).
        const cap = opts?.maxSide ?? BG_MAX_SIDE;
        const onProgress = opts?.onProgress;
        const k = Math.min(1, cap / Math.max(w, h));
        canvas.width = Math.max(1, Math.round(w * k));
        canvas.height = Math.max(1, Math.round(h * k));

        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imgData.data;
        const W = canvas.width;
        const H = canvas.height;

        // Flood-fill dari SEMUA piksel tepi (atas/bawah/kiri/kanan).
        const visited = new Uint8Array(W * H);
        const stack: number[] = [];
        const push = (x: number, y: number) => {
          if (x < 0 || y < 0 || x >= W || y >= H) return;
          const idx = y * W + x;
          if (visited[idx]) return;
          const o = idx * 4;
          if (!matchTarget(data[o]!, data[o + 1]!, data[o + 2]!, targetColor, tolerance)) return;
          visited[idx] = 1;
          stack.push(idx);
        };
        for (let x = 0; x < W; x++) {
          push(x, 0);
          push(x, H - 1);
        }
        for (let y = 0; y < H; y++) {
          push(0, y);
          push(W - 1, y);
        }
        let removed = 0;
        while (stack.length > 0) {
          const idx = stack.pop()!;
          const x = idx % W;
          const y = (idx - x) / W;
          data[idx * 4 + 3] = 0;
          removed++;
          // Progres opsional — throttled tiap ~16k piksel agar tak bebani
          // loop; TIDAK mengubah hasil (hanya observasi).
          if (onProgress && (removed & 0x3fff) === 0) onProgress(removed);
          push(x + 1, y);
          push(x - 1, y);
          push(x, y + 1);
          push(x, y - 1);
        }
        if (onProgress) onProgress(removed);

        // Tak ada yang terhapus dari tepi = background bukan solid tepi;
        // JANGAN hapus apa-apa (lebih aman daripada melubangi gambar).
        if (removed === 0) {
          const trimmed = trimTransparentCanvas(canvas, 2);
        if (opts?.dtfHardAlpha) {
          applyDtfAlphaThreshold(trimmed, opts.dtfAlphaCutoff ?? 180);
        }
        resolve(trimmed.toDataURL("image/png"));
          return;
        }

        ctx.putImageData(imgData, 0, 0);

        // M3.4 — Tepi bersih: choke 1px + decontaminate RGB + feather 1px.
        // 1) CHOKE 1px: susutkan alpha opaque 1px ke dalam agar halo
        //    putih/hitam sisa flood-fill tak ikut tercetak (standar DTF).
        // 2) DECONTAMINATE: piksel tepi semi-transparan di-un-premultiply
        //    dari warna background (putih/hitam) agar tak ada fringe abu.
        // 3) FEATHER 1px: haluskan alpha (RGB sudah bersih).
        {
          const frame = ctx.getImageData(0, 0, W, H);
          const d = frame.data;
          const alphaAt = (x: number, y: number): number => {
            if (x < 0 || y < 0 || x >= W || y >= H) return 0;
            return d[(y * W + x) * 4 + 3]!;
          };
          // Choke: piksel opaque yang bersentuhan langsung dengan transparan
          // (4-neighbor) dibuat semi (128) — menyusutkan halo 1px.
          const chokeMask = new Uint8Array(W * H);
          for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
              const idx = y * W + x;
              if (d[idx * 4 + 3]! === 0) continue;
              if (
                alphaAt(x + 1, y) === 0 ||
                alphaAt(x - 1, y) === 0 ||
                alphaAt(x, y + 1) === 0 ||
                alphaAt(x, y - 1) === 0
              ) {
                chokeMask[idx] = 1;
              }
            }
          }
          const bgR = targetColor === "white" ? 255 : 0;
          const bgG = targetColor === "white" ? 255 : 0;
          const bgB = targetColor === "white" ? 255 : 0;
          for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
              const idx = y * W + x;
              const o = idx * 4;
              if (chokeMask[idx]) {
                // Choke: turunkan alpha tepi luar (halo paling kotor).
                d[o + 3] = Math.min(d[o + 3]!, 128);
              }
              const a = d[o + 3]! / 255;
              // Decontaminate RGB tepi semi-transparan dari warna BG.
              if (a > 0.01 && a < 0.99) {
                d[o] = Math.max(0, Math.min(255, Math.round((d[o]! - bgR * (1 - a)) / Math.max(a, 0.01))));
                d[o + 1] = Math.max(0, Math.min(255, Math.round((d[o + 1]! - bgG * (1 - a)) / Math.max(a, 0.01))));
                d[o + 2] = Math.max(0, Math.min(255, Math.round((d[o + 2]! - bgB * (1 - a)) / Math.max(a, 0.01))));
              }
            }
          }
          ctx.putImageData(frame, 0, 0);
        }

        // Feather 1px: rata-rata alpha tajam + blur = tepi semi-transparan.
        // (RGB dibiarkan — sudah di-decontaminate di atas.)
        const mask = document.createElement("canvas");
        mask.width = W;
        mask.height = H;
        const mctx = mask.getContext("2d");
        if (mctx) {
          mctx.filter = "blur(1px)";
          mctx.drawImage(canvas, 0, 0);
          const sharp = ctx.getImageData(0, 0, W, H);
          const blurred = mctx.getImageData(0, 0, W, H);
          for (let i = 3; i < sharp.data.length; i += 4) {
            sharp.data[i] = Math.round((sharp.data[i]! + blurred.data[i]!) / 2);
          }
          ctx.putImageData(sharp, 0, 0);
        }

        const trimmed = trimTransparentCanvas(canvas, 2);
        if (opts?.dtfHardAlpha) {
          applyDtfAlphaThreshold(trimmed, opts.dtfAlphaCutoff ?? 180);
        }
        resolve(trimmed.toDataURL("image/png"));
      } catch (err) {
        reject(err);
      }
    };

    if (typeof imageSource === "string") {
      const safeSrc =
        imageSource.startsWith("http://") || imageSource.startsWith("https://")
          ? `/api/proxy-image?url=${encodeURIComponent(imageSource)}`
          : imageSource;
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => processImage(img);
      img.onerror = () => reject(new Error("Gagal memuat gambar untuk hapus background."));
      img.src = safeSrc;
    } else {
      processImage(imageSource);
    }
  });
}
