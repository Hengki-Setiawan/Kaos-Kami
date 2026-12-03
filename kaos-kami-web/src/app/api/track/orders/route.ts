import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, desc, eq, inArray, or } from "drizzle-orm";
import { db } from "@/lib/db";
import { Address, Order, Verification } from "@/lib/drizzle-schema";
import { hashOtp } from "@/lib/otp";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";

const TrackSchema = z.object({
  phoneNumber: z.string().min(9).max(20),
  // P1: seragam dengan verify-otp — kode selalu tepat 6 digit (anti brute-force space lebar).
  code: z.string().regex(/^\d{6}$/),
});

/**
 * POST /api/track/orders — Lacak pesanan TANPA daftar: verifikasi OTP WA,
 * lalu kembalikan order milik nomor itu (lean, tanpa PII penuh).
 * OTP satu-pakai (dihapus seperti verify-otp) + rate-limit ganda.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rl = await checkRateLimitAsync(`track:ip:${ip}`, 10, 300);
    if (rl.isLimited) {
      return NextResponse.json({ error: "Terlalu sering." }, { status: 429, headers: rateLimitHeaders(rl, 10) });
    }
    const parsed = TrackSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ error: "WA & kode wajib" }, { status: 400 });
    // I3: kunci OTP + lookup user kanonis (anti gagal lintas format 08/62).
    const { canonicalPhone } = await import("@/lib/phone");
    const clean = canonicalPhone(parsed.data.phoneNumber);
    if (!clean) return NextResponse.json({ error: "WA & kode wajib" }, { status: 400 });
    const phoneRl = await checkRateLimitAsync(`track:phone:${clean}`, 5, 300);
    if (phoneRl.isLimited) {
      return NextResponse.json({ error: "Terlalu banyak percobaan." }, { status: 429, headers: rateLimitHeaders(phoneRl, 5) });
    }

    const record = await db.query.Verification.findFirst({
      where: (t, { and, eq }) => and(eq(t.identifier, `otp:${clean}`), eq(t.value, hashOtp(parsed.data.code))),
      orderBy: (t, { desc }) => desc(t.createdAt),
    });
    if (!record || new Date() > record.expiresAt) {
      return NextResponse.json({ error: "Kode salah atau kadaluarsa" }, { status: 400 });
    }
    await db.delete(Verification).where(eq(Verification.identifier, `otp:${clean}`)).catch(() => {});

    // DB menyimpan 0.../62... campur — cocokkan User.phoneNumber DAN Address.phoneNumber
    // (tamu ready-stock memiliki User.phoneNumber null, tapi nomor WA tersimpan di Address).
    const alt0 = clean.startsWith("62") ? `0${clean.slice(2)}` : clean;
    const [user, addrRows] = await Promise.all([
      db.query.User.findFirst({
        where: (t, { or: orFn, eq: eqFn }) => orFn(eqFn(t.phoneNumber, clean), eqFn(t.phoneNumber, alt0)),
        columns: { id: true },
      }),
      db
        .select({ id: Address.id })
        .from(Address)
        .where(or(eq(Address.phoneNumber, clean), eq(Address.phoneNumber, alt0)))
        .limit(30),
    ]);
    const addrIds = addrRows.map((a) => a.id);
    if (!user && addrIds.length === 0) return NextResponse.json({ success: true, orders: [] });
    const whereClause =
      user && addrIds.length > 0
        ? or(eq(Order.userId, user.id), inArray(Order.shippingAddressId, addrIds))
        : user
          ? eq(Order.userId, user.id)
          : inArray(Order.shippingAddressId, addrIds);
    const orders = await db.query.Order.findMany({
      where: () => whereClause,
      orderBy: [desc(Order.createdAt)],
      limit: 10,
      columns: { id: true, orderNumber: true, status: true, totalIdr: true, createdAt: true, deliveryMethod: true, trackingNumber: true, reviewNote: true },
      with: { items: { columns: { quantity: true, snapshotName: true } } },
    });
    return NextResponse.json({ success: true, orders });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Internal error" }, { status: 500 });
  }
}
