import { describe, it, expect } from "vitest";
import { nextOrderNumber } from "./orderNumber";
import { checkRateLimit } from "./security/rateLimiter";
import { extractR2KeysFromDesign } from "./r2";
import { catalogStockKey, formatCatalogStockMarker, parseCatalogStockMarkers } from "./catalogStock";
import { isRealCustomerEmail } from "./notifications/email";

describe("free-tier & scale hardening (Nov 2026)", () => {
  it("nextOrderNumber generates KK-YYYYMMDD-XXXXXX 6-char high-entropy IDs", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const num = nextOrderNumber();
      expect(num).toMatch(/^KK-\d{8}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);
      seen.add(num);
    }
    expect(seen.size).toBe(100);
  });

  it("checkRateLimit enforces weighted cost in a single call", () => {
    const key = `w-${Date.now()}-${Math.random()}`;
    expect(checkRateLimit(key, 10, 60, 4).isLimited).toBe(false);
    expect(checkRateLimit(key, 10, 60, 6).isLimited).toBe(false);
    expect(checkRateLimit(key, 10, 60, 1).isLimited).toBe(true);
  });

  it("extractR2KeysFromDesign extracts decals, previews, and JSON-map masterAssetUrl keys", () => {
    const keys = extractR2KeysFromDesign({
      decals: [{ r2Key: "decals/a.png" }, { url: "https://pub-123.r2.dev/decals/b.png?v=1" }],
      previewImageFrontUrl: "https://pub-123.r2.dev/previews/front.png",
      masterAssetUrl: JSON.stringify({
        front: { url: "https://pub-123.r2.dev/masters/m-front.png" },
        back: "https://pub-123.r2.dev/masters/m-back.png",
      }),
    });
    expect(keys).toContain("decals/a.png");
    expect(keys).toContain("decals/b.png");
    expect(keys).toContain("previews/front.png");
    expect(keys).toContain("masters/m-front.png");
    expect(keys).toContain("masters/m-back.png");
  });

  it("catalogStock marker roundtrips cleanly", () => {
    const marker = formatCatalogStockMarker([{ cpId: "catprod_1", size: "xl", qty: 3 }]);
    expect(marker).toBe("[CATSTOCK:catprod_1:XL:3]");
    expect(parseCatalogStockMarkers(`note | ${marker}`)).toEqual([{ cpId: "catprod_1", size: "XL", qty: 3 }]);
    expect(catalogStockKey("catprod_1", "xl")).toBe("catstock:catprod_1:XL");
  });

  it("isRealCustomerEmail rejects synthetic guest/deleted addresses", () => {
    expect(isRealCustomerEmail("user@gmail.com")).toBe(true);
    expect(isRealCustomerEmail("081234.ab@guest.kaoskami.local")).toBe(false);
    expect(isRealCustomerEmail("62812@kaoskami.phone")).toBe(false);
    expect(isRealCustomerEmail("del@deleted.local")).toBe(false);
    expect(isRealCustomerEmail(null)).toBe(false);
  });
});
