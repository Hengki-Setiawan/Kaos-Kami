import { describe, expect, it } from "vitest";
import {
  allocateSequentialUniqueCode,
  crc16Ccitt,
  generateDynamicQris,
  parseIndonesianCurrencyAmount,
  validateStaticQris,
} from "./qrisDynamic";

// Contoh payload QRIS statis EMVCo yang valid (checksum dihitung ulang oleh helper di test)
function buildSampleStaticQris(merchantName = "KAOS KAMI MAKASSAR"): string {
  const m = merchantName;
  const body =
    `000201010211` +
    `26260011ID.DANA.WWW01071234567` +
    `52045651` +
    `5303360` +
    `5802ID` +
    `59${String(m.length).padStart(2, "0")}${m}` +
    `6008MAKASSAR` +
    `6304`;
  return `${body}${crc16Ccitt(body)}`;
}

describe("qrisDynamic", () => {
  it("computes standard EMVCo CRC16-CCITT test vector", () => {
    expect(crc16Ccitt("123456789")).toBe("29B1");
  });

  it("validates static QRIS and extracts merchant name", () => {
    const sample = buildSampleStaticQris("KAOS KAMI");
    const res = validateStaticQris(sample);
    expect(res.valid).toBe(true);
    if (res.valid) {
      expect(res.merchantName).toBe("KAOS KAMI");
    }
  });

  it("rejects corrupted CRC16 static QRIS", () => {
    const sample = buildSampleStaticQris("KAOS KAMI");
    const broken = sample.slice(0, -4) + "0000";
    const res = validateStaticQris(broken);
    expect(res.valid).toBe(false);
  });

  it("converts static QRIS (01=11) into dynamic QRIS (01=12) with locked Tag 54 amount & valid CRC", () => {
    const sample = buildSampleStaticQris("KAOS KAMI");
    const dynamicQris = generateDynamicQris(sample, 78999);

    expect(dynamicQris).toContain("010212");
    expect(dynamicQris).toContain("540578999");
    expect(validateStaticQris(dynamicQris).valid).toBe(true);
  });

  it("allocates smallest-first sequential unique code discounts without collision", () => {
    const used = new Set<number>([79999, 79998]); // -1 dan -2 sudah dipakai order aktif
    expect(allocateSequentialUniqueCode(80000, used)).toBe(3); // dapat -3 => Rp 79.997
    expect(allocateSequentialUniqueCode(80000, new Set())).toBe(1); // order pertama dapat -1 => Rp 79.999
    expect(allocateSequentialUniqueCode(1000, new Set())).toBeNull(); // tidak boleh turun di bawah Rp 1.000
  });

  it("parses Indonesian notification amounts from DANA Bisnis / GoPay / BCA text", () => {
    expect(parseIndonesianCurrencyAmount(78999)).toBe(78999);
    expect(
      parseIndonesianCurrencyAmount("Pembayaran QRIS masuk sebesar Rp78.999 dari BUDI SANTOSO")
    ).toBe(78999);
    expect(
      parseIndonesianCurrencyAmount("DANA Bisnis: Transaksi berhasil IDR 124,998.00 via QRIS")
    ).toBe(124998);
    expect(parseIndonesianCurrencyAmount("Notifikasi promo cashback tanpa nominal uang")).toBeNull();
  });
});
