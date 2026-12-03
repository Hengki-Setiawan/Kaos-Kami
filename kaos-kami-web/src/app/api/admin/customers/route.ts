import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { User } from "@/lib/drizzle-schema";
import { headers } from "next/headers";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";
import { resolveFreshRole } from "@/lib/security/authGuard";

const PatchSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(["CUSTOMER", "ADMIN", "PRODUCTION_STAFF", "COURIER", "SUPER_ADMIN"]),
});

/** GET /api/admin/customers — daftar user paginated (admin only). */
export async function GET(req: NextRequest) {
  const rl = await checkRateLimitAsync(`admin-cust:ip:${getClientIp(req)}`, 30, 60);
  if (rl.isLimited) return NextResponse.json({ error: "Rate limited" }, { status: 429, headers: rateLimitHeaders(rl, 30) });
  try {
    const { auth } = await import("@/lib/auth");
    const hdrs = await headers();
    const session = await auth.api.getSession({ headers: hdrs as any });
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const myRole = await resolveFreshRole(session.user.id, (session.user as any)?.role);
    if (!["ADMIN", "SUPER_ADMIN"].includes(myRole)) {
      return NextResponse.json({ error: "Forbidden: khusus admin" }, { status: 403 });
    }
    const sp = new URL(req.url).searchParams;
    const page = Math.max(1, Number(sp.get("page")) || 1);
    const limit = Math.max(1, Math.min(100, Number(sp.get("limit")) || 20));
    // Sanitasi wildcard LIKE + backslash (selaras halaman admin).
    const q = (sp.get("q") || "").trim().replace(/[%_\\]/g, "").slice(0, 64);
    // limit+1: deteksi hasMore tanpa query COUNT tambahan.
    const rows = await db.query.User.findMany({
      where: q
        ? (t, { or, like }) =>
            or(like(t.name, `%${q}%`), like(t.email, `%${q}%`), like(t.phoneNumber, `%${q}%`))
        : undefined,
      orderBy: (t, { desc }) => [desc(t.createdAt)],
      limit: limit + 1,
      offset: (page - 1) * limit,
      // Eksplisit: JANGAN pernah kirim passwordHash ke admin list.
      columns: { id: true, name: true, email: true, phoneNumber: true, role: true, emailVerified: true, createdAt: true },
    });
    const hasMore = rows.length > limit;
    return NextResponse.json({ success: true, page, limit, hasMore, users: hasMore ? rows.slice(0, limit) : rows });
  } catch (err: any) {
    console.error("[admin/customers GET] error:", err?.message);
    return NextResponse.json({ error: "Gagal memuat daftar pelanggan" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const rl = await checkRateLimitAsync(`admin-cust:ip:${getClientIp(req)}`, 30, 60);
  if (rl.isLimited) return NextResponse.json({ error: "Rate limited" }, { status: 429, headers: rateLimitHeaders(rl, 30) });
  try {
    const { auth } = await import("@/lib/auth");
    const hdrs = await headers();
    const session = await auth.api.getSession({ headers: hdrs as any });
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const myRole = await resolveFreshRole(session.user.id, (session.user as any)?.role);
    const myId = (session?.user as any)?.id;
    if (!["ADMIN", "SUPER_ADMIN"].includes(myRole)) {
      return NextResponse.json({ error: "Forbidden: khusus admin" }, { status: 403 });
    }
    const parsed = PatchSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ error: "Invalid" }, { status: 400 });
    const { userId, role } = parsed.data;
    if (userId === myId) {
      return NextResponse.json({ error: "Tidak bisa ubah role sendiri (anti-lockout)" }, { status: 400 });
    }
    // Cegah eskalasi lateral: hanya SUPER_ADMIN boleh memberi/mencabut SUPER_ADMIN.
    const target = await db.query.User.findFirst({
      where: (t, { eq }) => eq(t.id, userId),
      columns: { role: true },
    });
    if (!target) return NextResponse.json({ error: "User tidak ditemukan" }, { status: 404 });
    // Hanya SUPER_ADMIN yang boleh memberi/mencabut peran admin. Tanpa ini,
    // ADMIN bisa membuat ADMIN baru (eskalasi lateral) atau menurunkan admin lain.
    const touchesAdminRole =
      ["ADMIN", "SUPER_ADMIN"].includes(role) ||
      ["ADMIN", "SUPER_ADMIN"].includes(target.role);
    if (touchesAdminRole && myRole !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Hanya SUPER_ADMIN yang boleh mengelola akun ADMIN/SUPER_ADMIN" },
        { status: 403 }
      );
    }
    await db.update(User).set({ role }).where(eq(User.id, userId));
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[admin/customers GET] error:", err?.message);
    return NextResponse.json({ error: "Gagal memuat daftar pelanggan" }, { status: 500 });
  }
}
