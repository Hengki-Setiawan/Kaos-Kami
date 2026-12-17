import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { UserDevice } from "@/lib/drizzle-schema";

interface FcmCreds {
  projectId: string;
  clientEmail: string;
  privateKeyPem: string;
}

let cachedAccessToken: { token: string; expMs: number } | null = null;

function getFcmCredentials(): FcmCreds | null {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      if (parsed?.project_id && parsed?.client_email && parsed?.private_key) {
        return {
          projectId: String(parsed.project_id),
          clientEmail: String(parsed.client_email),
          privateKeyPem: String(parsed.private_key).replace(/\\n/g, "\n"),
        };
      }
    } catch {}
  }
  const projectId = process.env.FCM_PROJECT_ID || "";
  const clientEmail = process.env.FCM_CLIENT_EMAIL || "";
  const privateKeyPem = (process.env.FCM_PRIVATE_KEY || "").replace(/\\n/g, "\n");
  if (projectId && clientEmail && privateKeyPem) {
    return { projectId, clientEmail, privateKeyPem };
  }
  return null;
}

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/-----BEGIN [A-Z ]+-----/g, "")
    .replace(/-----END [A-Z ]+-----/g, "")
    .replace(/\s+/g, "");
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

async function getGoogleAccessToken(creds: FcmCreds): Promise<string | null> {
  if (cachedAccessToken && cachedAccessToken.expMs > Date.now() + 60_000) {
    return cachedAccessToken.token;
  }
  const cryptoSubtle = globalThis.crypto?.subtle;
  if (!cryptoSubtle) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claimB64 = base64UrlEncode(
    JSON.stringify({
      iss: creds.clientEmail,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const unsigned = `${headerB64}.${claimB64}`;

  const key = await cryptoSubtle.importKey(
    "pkcs8",
    pemToArrayBuffer(creds.privateKeyPem),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await cryptoSubtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(unsigned)
  );
  const assertion = `${unsigned}.${base64UrlEncode(new Uint8Array(sigBuf))}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const data = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null;
  if (!data?.access_token) return null;
  cachedAccessToken = {
    token: data.access_token,
    expMs: Date.now() + Math.max(300, (data.expires_in || 3600) - 120) * 1000,
  };
  return cachedAccessToken.token;
}

/**
 * Kirim Push Notification gratis via Firebase Cloud Messaging HTTP v1 (Workers-safe,
 * murni WebCrypto RS256 tanpa package npm). Fail-soft jika FCM env belum diset.
 */
export async function sendUserPushNotification(input: {
  userId?: string | null;
  title: string;
  body: string;
  data?: Record<string, string>;
}): Promise<{ sent: number; failed: number; skipped?: boolean }> {
  try {
    if (!input.userId) return { sent: 0, failed: 0, skipped: true };
    const creds = getFcmCredentials();
    if (!creds) return { sent: 0, failed: 0, skipped: true };
    if (typeof db?.query?.UserDevice?.findMany !== "function") {
      return { sent: 0, failed: 0, skipped: true };
    }

    const devices = await db.query.UserDevice.findMany({
      where: (t, { eq: eqFn }) => eqFn(t.userId, input.userId!),
      columns: { id: true, pushToken: true },
      limit: 10,
    });
    if (!devices.length) return { sent: 0, failed: 0, skipped: true };

    const accessToken = await getGoogleAccessToken(creds);
    if (!accessToken) return { sent: 0, failed: devices.length };

    let sent = 0;
    let failed = 0;
    const endpoint = `https://fcm.googleapis.com/v1/projects/${creds.projectId}/messages:send`;

    await Promise.allSettled(
      devices.map(async (dev) => {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            message: {
              token: dev.pushToken,
              notification: {
                title: input.title.slice(0, 100),
                body: input.body.slice(0, 240),
              },
              android: {
                notification: {
                  channel_id: "kaoskami_orders",
                },
              },
              data: input.data || {},
            },
          }),
          signal: AbortSignal.timeout(5000),
        });
        if (res.ok) {
          sent++;
        } else {
          failed++;
          if (res.status === 404 || res.status === 410) {
            await db.delete(UserDevice).where(eq(UserDevice.id, dev.id)).catch(() => {});
          }
        }
      })
    );
    return { sent, failed };
  } catch (e: any) {
    console.warn("[fcm] push notification skipped/error:", e?.message);
    return { sent: 0, failed: 0 };
  }
}
