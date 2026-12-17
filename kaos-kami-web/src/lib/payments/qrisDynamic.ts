/**
 * Utilitas QRIS Mandiri (EMVCo Dynamic QRIS Generator) & Kode Unik Diskon Berurutan.
 *
 * Arsitektur:
 * - Static QRIS (Tag 01 = "11") dari merchant (DANA Bisnis / GoPay Merchant / BCA)
 *   dikonversi menjadi Dynamic QRIS (Tag 01 = "12") dengan menyisipkan Tag 54 (nominal IDR)
 *   dan menghitung ulang CRC16-CCITT (Tag 63).
 * - Kode unik berurutan (Smallest-First: 1, 2, 3, ...) BUKAN biaya tambahan,
 *   melainkan PENGURANGAN harga (`Total Bayar = Harga Asli - U`) agar pembeli
 *   merasa diuntungkan sekaligus nominal pembayaran unik dan terlacak otomatis.
 */

export interface EmvTlvNode {
  tag: string;
  value: string;
}

/**
 * CRC-16/CCITT-FALSE sesuai spesifikasi EMVCo QR Code (poly 0x1021, init 0xFFFF).
 * Vektor uji resmi: crc16Ccitt("123456789") === "29B1".
 */
export function crc16Ccitt(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/**
 * Mengurai string EMVCo TLV root menjadi daftar pasangan { tag, value }.
 */
export function parseEmvTlv(payload: string): EmvTlvNode[] {
  const clean = payload.trim();
  const nodes: EmvTlvNode[] = [];
  let idx = 0;
  while (idx < clean.length) {
    if (idx + 4 > clean.length) {
      throw new Error("Format QRIS TLV tidak lengkap.");
    }
    const tag = clean.slice(idx, idx + 2);
    const lenStr = clean.slice(idx + 2, idx + 4);
    if (!/^\d{2}$/.test(lenStr)) {
      throw new Error(`Panjang tag ${tag} tidak valid.`);
    }
    const len = Number(lenStr);
    const valueStart = idx + 4;
    const valueEnd = valueStart + len;
    if (valueEnd > clean.length) {
      throw new Error(`Nilai tag ${tag} melebihi panjang payload QRIS.`);
    }
    nodes.push({ tag, value: clean.slice(valueStart, valueEnd) });
    idx = valueEnd;
  }
  return nodes;
}

function serializeEmvTlv(nodes: EmvTlvNode[]): string {
  return nodes
    .map((n) => `${n.tag}${String(n.value.length).padStart(2, "0")}${n.value}`)
    .join("");
}

/**
 * Validasi string QRIS statis/dinamis EMVCo beserta checksum CRC16-CCITT (Tag 63).
 */
export function validateStaticQris(
  raw: string
): { valid: true; normalized: string; merchantName?: string } | { valid: false; error: string } {
  const clean = raw.replace(/[\r\n\t]+/g, "").trim();
  if (!clean) {
    return { valid: false, error: "String QRIS tidak boleh kosong." };
  }
  if (!clean.startsWith("000201")) {
    return { valid: false, error: "Payload QRIS harus diawali header EMVCo '000201'." };
  }
  try {
    const nodes = parseEmvTlv(clean);
    const crcNode = nodes[nodes.length - 1];
    if (!crcNode || crcNode.tag !== "63" || crcNode.value.length !== 4) {
      return { valid: false, error: "Tag CRC16 (63) tidak ditemukan di akhir QRIS." };
    }
    const bodyWithoutCrcValue = clean.slice(0, clean.length - 4);
    const expectedCrc = crc16Ccitt(bodyWithoutCrcValue);
    if (crcNode.value.toUpperCase() !== expectedCrc) {
      return {
        valid: false,
        error: `Checksum CRC16 QRIS tidak cocok (terbaca ${crcNode.value}, seharusnya ${expectedCrc}). Pastikan salinan QRIS utuh.`,
      };
    }
    const merchantNode = nodes.find((n) => n.tag === "59");
    return {
      valid: true,
      normalized: clean,
      merchantName: merchantNode?.value?.trim() || undefined,
    };
  } catch (err: any) {
    return { valid: false, error: err?.message || "Format QRIS tidak valid." };
  }
}

/**
 * Mengubah QRIS statis (atau QRIS yang sudah ada) menjadi Dynamic QRIS
 * dengan nominal terkunci (Tag 54) dan Tag 01 = "12" (Dynamic).
 */
export function generateDynamicQris(staticQris: string, amountIdr: number): string {
  if (!Number.isFinite(amountIdr) || amountIdr < 100) {
    throw new Error("Nominal QRIS minimal Rp 100.");
  }
  const check = validateStaticQris(staticQris);
  if (!check.valid) {
    throw new Error(check.error);
  }

  const roundedAmount = String(Math.round(amountIdr));
  const nodes = parseEmvTlv(check.normalized).filter((n) => n.tag !== "54" && n.tag !== "63");

  const updated: EmvTlvNode[] = [];
  let insertedAmount = false;
  let hasTag01 = false;

  for (const node of nodes) {
    if (node.tag === "01") {
      hasTag01 = true;
      updated.push({ tag: "01", value: "12" });
      continue;
    }
    updated.push(node);
    // Sisipkan Tag 54 tepat setelah Tag 53 (Transaction Currency: 360) sesuai urutan EMVCo
    if (node.tag === "53" && !insertedAmount) {
      updated.push({ tag: "54", value: roundedAmount });
      insertedAmount = true;
    }
  }

  if (!hasTag01) {
    updated.splice(1, 0, { tag: "01", value: "12" });
  }
  if (!insertedAmount) {
    updated.push({ tag: "54", value: roundedAmount });
  }

  const bodyWithCrcPrefix = `${serializeEmvTlv(updated)}6304`;
  const crc = crc16Ccitt(bodyWithCrcPrefix);
  return `${bodyWithCrcPrefix}${crc}`;
}

/**
 * Memilih kode unik diskon terkecil yang belum dipakai (`1, 2, 3, ...`)
 * sehingga `Total Bayar = baseTotalIdr - U` tidak bertabrakan dengan order aktif
 * dan tetap >= `minFinalTotal` (default Rp 1.000).
 */
export function allocateSequentialUniqueCode(
  baseTotalIdr: number,
  usedTotals: Set<number>,
  maxUnique = 500,
  minFinalTotal = 1000
): number | null {
  if (!Number.isSafeInteger(baseTotalIdr) || baseTotalIdr <= minFinalTotal) {
    return null;
  }
  const maxAllowed = Math.min(maxUnique, baseTotalIdr - minFinalTotal);
  for (let u = 1; u <= maxAllowed; u++) {
    const candidateTotal = baseTotalIdr - u;
    if (!usedTotals.has(candidateTotal)) {
      return u;
    }
  }
  return null;
}

/**
 * Mengekstrak nominal Rupiah (integer) dari angka atau teks notifikasi Android (DANA Bisnis, GoPay Merchant, BCA).
 * Contoh yang didukung:
 * - 78999
 * - "Pembayaran QRIS masuk sebesar Rp78.999 dari BUDI"
 * - "Transaksi berhasil IDR 124,998.00"
 */
export function parseIndonesianCurrencyAmount(raw: string | number | null | undefined): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw >= 100 && raw <= 500_000_000 ? Math.round(raw) : null;
  }
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Angka murni (misal "78999" atau "78999.00")
  if (/^\d+(?:[.,]00)?$/.test(trimmed)) {
    const num = Number(trimmed.replace(/[.,]00$/, ""));
    return Number.isSafeInteger(num) && num >= 100 && num <= 500_000_000 ? num : null;
  }

  // Cari pola mata uang Rp / IDR terlebih dahulu — ambil kemunculan TERAKHIR
  // (hindari menangkap "Saldo DANA Rp 500.000 bertambah Rp 78.999" -> 500000)
  const rpMatches = [...trimmed.matchAll(/(?:rp\.?|idr)\s*([\d.,]+?)(?:[.,]00)?(?=\s|$|[^\d.,])/gi)];
  const lastRp = rpMatches.length > 0 ? rpMatches[rpMatches.length - 1]?.[1] : undefined;
  const rawCandidate = lastRp ?? trimmed.match(/\b(\d{1,3}(?:[.,]\d{3})+|\d{4,9})\b/)?.[1];
  if (!rawCandidate) return null;

  // Buang tanda baca akhir kalimat (mis. "100.000,00.") dan desimal sen (,00 / .00)
  const candidateStr = rawCandidate.replace(/[.,]+$/, "");
  const cleaned = candidateStr.replace(/(?:,00|\.00)$/, "").replace(/[.,]/g, "");
  const parsed = Number(cleaned);
  return Number.isSafeInteger(parsed) && parsed >= 100 && parsed <= 500_000_000 ? parsed : null;
}
