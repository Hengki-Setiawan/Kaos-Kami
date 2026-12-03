import crypto from "crypto";
import { secretsEqual } from "@/lib/timingSafe";

function getCancelSecret(): string {
  return (
    process.env.BETTER_AUTH_SECRET ||
    process.env.AUTH_SECRET ||
    process.env.IPAYMU_API_KEY ||
    "kk-local-order-cancel-fallback"
  ).trim();
}

/**
 * Generates an order-scoped HMAC token allowing the creating guest browser
 * to cancel its own PENDING_PAYMENT order without opening an IDOR hole.
 */
export function createOrderCancelToken(orderId: string): string {
  if (!orderId) return "";
  return crypto
    .createHmac("sha256", getCancelSecret())
    .update(`cancel-order:${orderId}`)
    .digest("hex")
    .slice(0, 32);
}

/** Constant-time verification of an order cancel token. */
export function verifyOrderCancelToken(orderId: string, token: unknown): boolean {
  if (!orderId || typeof token !== "string") return false;
  const trimmed = token.trim();
  if (!/^[a-f0-9]{32}$/i.test(trimmed)) return false;
  const expected = createOrderCancelToken(orderId);
  return secretsEqual(expected, trimmed.toLowerCase());
}
