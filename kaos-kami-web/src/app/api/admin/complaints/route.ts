import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/lib/db";
import { OrderComplaint } from "@/lib/drizzle-schema";
import { eq, desc } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { isDevOrTest } from "@/lib/envMode";
import { resolveFreshRole } from "@/lib/security/authGuard";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";

export const dynamic = "force-dynamic";

const ALLOWED_ROLES = ["ADMIN", "SUPER_ADMIN", "PRODUCTION_STAFF"];

async function requireComplaintStaff(req: NextRequest) {
  const rl = await checkRateLimitAsync(`admin-complaints:ip:${getClientIp(req)}`, 40, 60);
  if (rl.isLimited) {
    return { error: NextResponse.json({ error: "Rate limited" }, { status: 429, headers: rateLimitHeaders(rl, 40) }) };
  }
  const hdrs = await headers();
  const session = await auth.api.getSession({ headers: hdrs as any }).catch(() => null);
  let role = session?.user?.id
    ? await resolveFreshRole(session.user.id, (session.user as any)?.role)
    : undefined;
  let userId = (session?.user as any)?.id || null;
  if (!role && isDevOrTest()) {
    const devRole = req.cookies.get("kaos_dev_role")?.value;
    if (devRole && ALLOWED_ROLES.includes(devRole)) {
      role = devRole;
      userId = userId || "admin-dev";
    }
  }
  if (!role || !ALLOWED_ROLES.includes(role)) {
    return { error: NextResponse.json({ error: session?.user ? "Forbidden" : "Unauthorized" }, { status: session?.user ? 403 : 401 }) };
  }
  return { role, userId };
}

/**
 * GET /api/admin/complaints
 * Mengambil daftar komplain pelanggan resmi dari tabel OrderComplaint di Turso.
 */
export async function GET(req: NextRequest) {
  try {
    const gate = await requireComplaintStaff(req);
    if (gate.error) return gate.error;

    const complaints = await db.query.OrderComplaint.findMany({
      with: {
        order: {
          columns: {
            id: true,
            orderNumber: true,
            totalIdr: true,
            status: true,
            deliveryMethod: true,
            trackingNumber: true,
          },
        },
        user: {
          columns: {
            id: true,
            name: true,
            phoneNumber: true,
            email: true,
          },
        },
      },
      orderBy: (t, { desc: d }) => d(t.createdAt),
      limit: 100,
    });

    return NextResponse.json({ success: true, items: complaints });
  } catch (err: any) {
    console.error("[ADMIN COMPLAINTS GET] Error:", err);
    return NextResponse.json({ error: "Gagal memuat komplain" }, { status: 500 });
  }
}

const PatchComplaintSchema = z.object({
  id: z.string().min(1).max(128),
  status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED", "REJECTED"]),
  resolutionNote: z.string().max(1000).optional(),
});

/**
 * PATCH /api/admin/complaints
 * Update resolusi komplain (OPEN, IN_PROGRESS, RESOLVED, REJECTED)
 */
export async function PATCH(req: NextRequest) {
  try {
    const gate = await requireComplaintStaff(req);
    if (gate.error) return gate.error;

    const body = await req.json().catch(() => null);
    const parsed = PatchComplaintSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.errors[0]?.message || "Input tidak valid" }, { status: 400 });
    }
    const { id, status, resolutionNote } = parsed.data;

    const res = await db
      .update(OrderComplaint)
      .set({
        status,
        resolutionNote: resolutionNote?.trim() || null,
        resolvedByUserId: gate.userId || "admin",
        resolvedAt: status === "RESOLVED" || status === "REJECTED" ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(OrderComplaint.id, id));
    if ((res.rowsAffected ?? 0) === 0) {
      return NextResponse.json({ error: "Komplain tidak ditemukan" }, { status: 404 });
    }

    return NextResponse.json({ success: true, message: "Status komplain diperbarui" });
  } catch (err: any) {
    console.error("[ADMIN COMPLAINTS PATCH] Error:", err);
    return NextResponse.json({ error: "Gagal memperbarui komplain" }, { status: 500 });
  }
}
