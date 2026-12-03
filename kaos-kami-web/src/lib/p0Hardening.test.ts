import { describe, it, expect } from "vitest";
import {
  catalogStockKey,
  extractCatalogSizeStocks,
  formatCatalogStockOkMarker,
  parseCatalogSizes,
  parseCatalogStockOkMarkers,
} from "./catalogStock";
import { uploadBase64ToR2 } from "./r2";

describe("P0 Wave 1 hardening guards", () => {
  it("parseCatalogSizes normalizes JSON arrays and CSV fallbacks to uppercase", () => {
    expect(parseCatalogSizes('["s"," m ","xl"]')).toEqual(["S", "M", "XL"]);
    expect(parseCatalogSizes("s, l, xxl")).toEqual(["S", "L", "XXL"]);
    expect(parseCatalogSizes(null)).toEqual([]);
  });

  it("extractCatalogSizeStocks populates defaults for missing keys and overrides present ones", () => {
    const map = new Map<string, number>([
      [catalogStockKey("cp_1", "M"), 4],
      [catalogStockKey("cp_1", "XL"), 0],
    ]);
    expect(extractCatalogSizeStocks("cp_1", '["S","M","XL"]', map)).toEqual({
      S: 25,
      M: 4,
      XL: 0,
    });
  });

  it("formatCatalogStockOkMarker & parseCatalogStockOkMarkers roundtrip cleanly", () => {
    const marker = formatCatalogStockOkMarker([
      { cpId: "cat_1", size: "m", qty: 2 },
      { cpId: "cat_2", size: "XL", qty: 1 },
    ]);
    expect(marker).toBe("[CATSTOCK_OK:cat_1:M:2] [CATSTOCK_OK:cat_2:XL:1]");
    expect(parseCatalogStockOkMarkers(`EXPRESS | ${marker} [STOCK_OK var:1]`)).toEqual([
      { cpId: "cat_1", size: "M", qty: 2 },
      { cpId: "cat_2", size: "XL", qty: 1 },
    ]);
  });

  it("uploadBase64ToR2 rejects SVG/HTML payloads disguised as data:image/png", async () => {
    const fakeSvgBase64 = Buffer.from('<svg onload="alert(1)"></svg>').toString("base64");
    const res = await uploadBase64ToR2(
      `data:image/png;base64,${fakeSvgBase64}`,
      "decals/test-spoof.png"
    );
    expect(res.success).toBe(false);
    expect(res.error).toContain("PNG, JPEG, atau WebP");
  });
});
