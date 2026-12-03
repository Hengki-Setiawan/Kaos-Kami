import { describe, it, expect } from "vitest";
import { isMakassarAddress } from "./shipping/deliveryOptions";
import { calculateMasterCourierRates } from "./shipping/masterShippingRates";
import { assertTransition } from "./orders/machine";
import { DecalLayerSchema } from "./schemas/design";
import { APPAREL_PHYSICAL_SPECS, REAL_WORLD_PRINT_LIMITS } from "./scaleCalibration";

describe("Gelombang 2-4 hardening & parity checks", () => {
  it("isMakassarAddress rejects Kabupaten Wajo while accepting Kec. Wajo Makassar", () => {
    expect(
      isMakassarAddress({
        city: "Kabupaten Wajo",
        fullAddress: "Jl. Jenderal Sudirman Sengkang, Kab. Wajo",
      })
    ).toBe(false);
    expect(
      isMakassarAddress({
        city: "Kota Makassar",
        district: "Wajo",
        fullAddress: "Jl. Banda Kec. Wajo Makassar",
      })
    ).toBe(true);
  });

  it("calculateMasterCourierRates does not mismatch Sulawesi Selatan to Makassar and resolves 90211", () => {
    expect(calculateMasterCourierRates("Sulawesi Selatan", 1000)).toBeNull();
    const mks = calculateMasterCourierRates("90211", 1000);
    expect(mks).not.toBeNull();
    expect(mks!.city.postalCode).toBe("90211");
    expect(mks!.rates.length).toBeGreaterThan(0);
  });

  it("assertTransition allows PAYMENT_CONFIRMED -> IN_PRODUCTION_QUEUE and PICKUP READY_TO_SHIP -> COMPLETED", () => {
    expect(() => assertTransition("ADMIN", "PAYMENT_CONFIRMED", "IN_PRODUCTION_QUEUE")).not.toThrow();
    expect(() => assertTransition("ADMIN", "READY_TO_SHIP", "COMPLETED")).not.toThrow();
    expect(() => assertTransition("ADMIN", "CANCELLED", "PENDING_PAYMENT")).toThrow();
    expect(() => assertTransition("PRODUCTION_STAFF", "PAYMENT_CONFIRMED", "CANCELLED")).toThrow();
  });

  it("DecalLayerSchema accepts side_left and side_right for web-mobile parity", () => {
    for (const side of ["side_left", "side_right"] as const) {
      const res = DecalLayerSchema.safeParse({
        id: `d_${side}`,
        url: "https://pub-123.r2.dev/decals/sample.png",
        name: "Side Print",
        targetSide: side,
        x: 0,
        y: 0,
        scale: 0.1,
        rotation: 0,
        opacity: 1,
      });
      expect(res.success).toBe(true);
    }
  });

  it("scaleCalibration enforces 35.0 cm DTF print cap consistently", () => {
    expect(REAL_WORLD_PRINT_LIMITS.maxPrintWidthCm).toBe(35.0);
    for (const spec of Object.values(APPAREL_PHYSICAL_SPECS)) {
      expect(spec.maxFrontWidthCm).toBeLessThanOrEqual(35.0);
      expect(spec.maxBackWidthCm).toBeLessThanOrEqual(35.0);
    }
  });
});
