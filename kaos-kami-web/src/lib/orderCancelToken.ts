import crypto from "crypto";
import { secretsEqual } from "@/lib/timingSafe";
import { isDevOrTest } from "@/lib/envMode";

function getCancelSecret(): string {
  const configured =
    process.env.BETTER_AUTH_SECRET ||
    process.env.AUTH_SECRET ||
    process.env.IPAYMU_API_KEY ||
    "";
  if (configured.trim()) return configured.trim();
  if (isDevOrTest()) return "kk-local-order-cancel-fallback";
  throw new Error("ORDER_CANCEL_SECRET missing in production");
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
