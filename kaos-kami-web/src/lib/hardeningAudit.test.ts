import { describe, it, expect } from "vitest";
import { getOrderCouponCode } from "./coupons";
import { calculateMasterCourierRates } from "./shipping/masterShippingRates";
import { isMakassarAddress } from "./shipping/deliveryOptions";
import { DecalLayerSchema } from "./schemas/design";

describe("hardening invariants (Nov 2026 audit)", () => {
  it("getOrderCouponCode extracts coupon even with [TEST_ORDER:ADMIN_BYPASS] suffix", () => {
    expect(getOrderCouponCode({ notes: "COUPON:HEMAT10", discountIdr: 10000 })).toBe("HEMAT10");
    expect(
      getOrderCouponCode({ notes: "COUPON:hemat10 | [TEST_ORDER:ADMIN_BYPASS]", discountIdr: 10000 })
    ).toBe("HEMAT10");
    expect(getOrderCouponCode({ notes: "[TEST_ORDER:ADMIN_BYPASS]", discountIdr: 0 })).toBeNull();
  });

  it("calculateMasterCourierRates resolves postal code & rejects ambiguous province-only query", () => {
    const byPostal = calculateMasterCourierRates("90211", 1000);
    expect(byPostal?.city.city).toContain("Makassar");

    const byCity = calculateMasterCourierRates("Surabaya", 1000);
    expect(byCity?.city.city).toContain("Surabaya");

    const provinceOnly = calculateMasterCourierRates("Sulawesi Selatan", 1000);
    expect(provinceOnly).toBeNull();
  });

  it("isMakassarAddress rejects Kab. Wajo while keeping Makassar districts free", () => {
    expect(
      isMakassarAddress({ fullAddress: "Jl. Andi Makkasau, Kab. Wajo, Sulawesi Selatan", city: "", district: "" })
    ).toBe(false);
    expect(
      isMakassarAddress({ fullAddress: "Tamalanrea Indah", city: "", district: "Tamalanrea" })
    ).toBe(true);
    expect(
      isMakassarAddress({ fullAddress: "Kec. Wajo", city: "", district: "" })
    ).toBe(true);
  });

  it("DecalLayerSchema supports side_left and side_right", () => {
    const sample = {
      id: "d1",
      url: "https://pub-123.r2.dev/test.png",
      name: "Logo",
      targetSide: "side_left",
      x: 0,
      y: 0,
      scale: 0.12,
      rotation: 0,
      opacity: 1,
    };
    expect(DecalLayerSchema.safeParse(sample).success).toBe(true);
    expect(DecalLayerSchema.safeParse({ ...sample, targetSide: "side_right" }).success).toBe(true);
  });
});
