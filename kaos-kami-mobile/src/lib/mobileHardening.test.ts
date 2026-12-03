import { describe, it, expect } from "vitest";
import {
  MOBILE_SIDE_BOX_CM,
  SERVER_ACCEPTED_SIDES,
} from "./3d/mobileScaleCalibration";
import {
  DTF_MAX_WIDTH_CM,
  clampWidthToDtf,
  dpiGate,
  estimateDpi,
  validatePrecisionInput,
} from "./pattern/mobilePrecision";
import { buildPriceChangeNotice, computeCartSubtotal } from "./checkoutParity";

describe("kaos-kami-mobile parity & 35cm calibration guards", () => {
  it("SERVER_ACCEPTED_SIDES includes side_left and side_right matching web DecalLayerSchema", () => {
    for (const side of ["front", "back", "left_sleeve", "right_sleeve", "side_left", "side_right", "hood"]) {
      expect(SERVER_ACCEPTED_SIDES.has(side)).toBe(true);
    }
  });

  it("MOBILE_SIDE_BOX_CM enforces <= 35.0 cm DTF print width limit", () => {
    expect(DTF_MAX_WIDTH_CM).toBe(35.0);
    for (const boxes of Object.values(MOBILE_SIDE_BOX_CM)) {
      if (boxes.front) expect(boxes.front.w).toBeLessThanOrEqual(35.0);
      if (boxes.back) expect(boxes.back.w).toBeLessThanOrEqual(35.0);
    }
  });

  it("clampWidthToDtf and validatePrecisionInput enforce 35.0 cm max and positive bounds", () => {
    expect(clampWidthToDtf(40)).toBe(35.0);
    expect(clampWidthToDtf(-5)).toBe(0);
    expect(validatePrecisionInput("tshirt", "front", { widthCm: 36, heightCm: 30, offsetCm: 8 }).length).toBeGreaterThan(0);
    expect(validatePrecisionInput("tshirt", "front", { widthCm: 28, heightCm: 35, offsetCm: 8 })).toEqual([]);
  });

  it("estimateDpi and dpiGate classify <150 bad, 150-299 ok, >=300 good", () => {
    const dpiLow = estimateDpi(1000, 35);
    expect(dpiLow).toBeLessThan(150);
    expect(dpiGate(dpiLow).tone).toBe("bad");

    const dpiHigh = estimateDpi(4200, 35);
    expect(dpiHigh).toBeGreaterThanOrEqual(300);
    expect(dpiGate(dpiHigh).tone).toBe("good");
  });

  it("computeCartSubtotal and buildPriceChangeNotice stay accurate", () => {
    expect(computeCartSubtotal([{ basePrice: 120000, sablonPrice: 35000, quantity: 2 }])).toBe(310000);
    expect(buildPriceChangeNotice(150000, 150000)).toBeNull();
    expect(buildPriceChangeNotice(150000, 165000)?.diff).toBe(15000);
  });
});
