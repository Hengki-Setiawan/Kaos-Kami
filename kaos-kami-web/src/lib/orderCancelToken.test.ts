import { describe, it, expect } from "vitest";
import { createOrderCancelToken, verifyOrderCancelToken } from "./orderCancelToken";

describe("orderCancelToken", () => {
  it("verifies a token generated for the same orderId", () => {
    const token = createOrderCancelToken("ord_abc123");
    expect(token).toMatch(/^[a-f0-9]{32}$/);
    expect(verifyOrderCancelToken("ord_abc123", token)).toBe(true);
    expect(verifyOrderCancelToken("ord_abc123", token.toUpperCase())).toBe(true);
  });

  it("rejects tokens for different orders or malformed inputs", () => {
    const token = createOrderCancelToken("ord_abc123");
    expect(verifyOrderCancelToken("ord_other999", token)).toBe(false);
    expect(verifyOrderCancelToken("ord_abc123", "")).toBe(false);
    expect(verifyOrderCancelToken("ord_abc123", "not-a-valid-hex-token")).toBe(false);
    expect(verifyOrderCancelToken("ord_abc123", undefined)).toBe(false);
  });
});
