import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, inArray, isNull, ne, or, sql, type SQLWrapper } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db } from "@/lib/db";
import { siteUrl } from "@/lib/siteUrl";
import {
  Order,
  OrderStatusEvent,
  ProductionTask,
  QcInspection,
  User,
} from "@/lib/drizzle-schema";
import { assertTransition, isTerminalStatus, type Role } from "@/lib/orders/machine";
import { isDevOrTest } from "@/lib/envMode";
// Kebijakan Fonnte owner 20 Sep 2026: HANYA OTP — route ini tak kirim WA.
import { headers } from "next/headers";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";
import { resolveFreshRole } from "@/lib/security/authGuard";

const PRODUCTION_ORDER_CHAIN = [
  "PAYMENT_CONFIRMED",
  "IN_PRODUCTION_QUEUE",
  "PRINTING",
  "QUALITY_CHECK",
  "READY_TO_SHIP",
] as const;

async function advanceOrderThroughChain(
  orderId: string,
  currentStatus: string,
  desiredStatus: string,
  actorRole: Role
): Promise<string> {
  let curStatus = currentStatus;
  const curIdx = PRODUCTION_ORDER_CHAIN.indexOf(curStatus as any);
  const targetIdx = PRODUCTION_ORDER_CHAIN.indexOf(desiredStatus as any);
  if (curIdx !== -1 && targetIdx > curIdx) {
    for (let i = curIdx + 1; i <= targetIdx; i++) {
      const hop = PRODUCTION_ORDER_CHAIN[i]!;
      assertTransition(actorRole, curStatus, hop);
      const race = await db
        .update(Order)
        .set({ status: hop })
        .where(and(eq(Order.id, orderId), eq(Order.status, curStatus)));
      if ((race.rowsAffected ?? 0) === 0) {
        throw new Error("CONFLICT");
      }
      curStatus = hop;
    }
    return curStatus;
  }
  assertTransition(actorRole, curStatus, desiredStatus);
  if (curStatus !== desiredStatus) {
    const race = await db
      .update(Order)
      .set({ status: desiredStatus })
      .where(and(eq(Order.id, orderId), eq(Order.status, curStatus)));
    if ((race.rowsAffected ?? 0) === 0) {
      throw new Error("CONFLICT");
    }
    curStatus = desiredStatus;
  }
  return curStatus;
}

// Escape karakter khusus LIKE (% _ \) — tanpa ini input user menjadi wildcard.
function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

// LIKE case-insensitive + ESCAPE eksplisit. Catatan: helper `ilike()` bawaan
// drizzle memancarkan keyword ILIKE yang DITOLAK Turso/libSQL, dan escape
// backslash tanpa klausa ESCAPE tidak berpengaruh di SQLite.
function ciLike(column: SQLWrapper, raw: string) {
  return sql`lower(${column}) like lower(${"%" + escapeLike(raw) + "%"}) escape '\\'`;
}

// Gate QC: task hanya boleh maju ke PACKAGING/DONE bila order sudah punya
// inspeksi terbaru yang LOLOS (checks kosong). Tanpa inspeksi / defect
// terbaru = blokir (409) agar barang cacat tak lolos ke packing.
async function checkQcPass(orderId: string): Promise<{ ok: true } | { ok: false; reason: string }> {
  const latest = await db.query.QcInspection.findMany({
    where: (t, { eq }) => eq(t.orderId, orderId),
    orderBy: (t, { desc }) => [desc(t.createdAt)],
    limit: 1,
    columns: { id: true, checksJson: true },
  });
  const head = latest[0];
  if (!head) {
    return {
      ok: false,
      reason:
        "QC belum lolos: belum ada inspeksi QC untuk order ini. Lakukan inspeksi (checks kosong = lolos) sebelum PACKAGING/DONE.",
    };
  }
  let checks: unknown;
  try {
    checks = JSON.parse(head.checksJson);
  } catch {
    return { ok: false, reason: "Data QC terakhir rusak — periksa ulang inspeksi sebelum PACKAGING/DONE." };
  }
  if (!Array.isArray(checks)) {
    return { ok: false, reason: "Data QC terakhir rusak — periksa ulang inspeksi sebelum PACKAGING/DONE." };
  }
  if (checks.length > 0) {
    return {
      ok: false,
      reason: `QC terbaru menemukan defect (${checks.join(", ")}) — lakukan rework sebelum PACKAGING/DONE.`,
    };
  }
  return { ok: true };
}

// appendNotes:true → tempel catatan baru di bawah catatan lama + aktor +
// timestamp (bukan overwrite). Tanpa append (atau catatan lama kosong) →
// ganti langsung. Kembalikan undefined bila tak ada notes baru di request.
function resolveTaskNotes(
  oldNotes: string | null | undefined,
  newNotes: string | undefined,
  append: boolean | undefined,
  actorUserId: string | null,
): string | undefined {
  if (newNotes === undefined) return undefined;
  if (!append || !oldNotes) return newNotes;
  const stamp = new Date().toISOString();
  return `${oldNotes}\n[${stamp} ${actorUserId ?? "workshop"}] ${newNotes}`.slice(0, 2000);
}

export async function GET(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rl = await checkRateLimitAsync(`admin-tasks:ip:${ip}`, 120, 60);
    if (rl.isLimited)
      return NextResponse.json({ error: "Rate limited" }, { status: 429, headers: rateLimitHeaders(rl, 120) });

    // RBAC: wajib login; PRODUCTION_STAFF hanya lihat assigned/unassigned, ADMIN lihat semua.
    // Anon SELALU 401 — data berisi PII pelanggan (nama, WA, alamat).
    let staffUserId: string | null = null;
    let isStaff = false;
    try {
      const { auth } = await import("@/lib/auth");
      const hdrs = await headers();
      const session = await auth.api.getSession({ headers: hdrs as any });
      let role = session?.user?.id
        ? await resolveFreshRole(session.user.id, (session.user as any)?.role)
        : undefined;
      let devId: string | undefined;

      if (!role && isDevOrTest()) {
        const devRole = req.cookies.get("kaos_dev_role")?.value;
        if (devRole && ["ADMIN", "SUPER_ADMIN", "PRODUCTION_STAFF"].includes(devRole)) {
          role = devRole;
          devId = req.cookies.get("kaos_dev_user_id")?.value || "dev-admin-id";
        }
      }

      if (!role) {
        return NextResponse.json({ error: "Unauthorized: silakan login" }, { status: 401 });
      }
      if (!["ADMIN", "SUPER_ADMIN", "PRODUCTION_STAFF"].includes(role)) {
        return NextResponse.json({ error: "Forbidden: khusus tim workshop" }, { status: 403 });
      }
      staffUserId = (session?.user as any)?.id || devId || "dev-admin-id";
      isStaff = role === "PRODUCTION_STAFF";
    } catch {
      return NextResponse.json({ error: "Unauthorized: silakan login" }, { status: 401 });
    }

    // ?q= cari nomor order (LIKE case-insensitive, wildcard di-escape).
    const sp = req.nextUrl.searchParams;
    const q = (sp.get("q") || "").trim().slice(0, 64);
    let orderIdFilter: string[] | undefined;
    if (q) {
      const matched = await db
        .select({ id: Order.id })
        .from(Order)
        .where(ciLike(Order.orderNumber, q))
        .limit(200);
      const ids = matched.map((m) => m.id);
      if (ids.length === 0) return NextResponse.json({ success: true, tasks: [] });
      orderIdFilter = ids;
    }

    const includeDone = sp.get("includeDone") === "1" || Boolean(q);
    const limitParam = Math.min(500, Math.max(1, Number(sp.get("limit")) || 200));
    const offsetParam = Math.max(0, Number(sp.get("offset")) || 0);
    const conds: SQLWrapper[] = [];
    if (!includeDone) {
      conds.push(ne(ProductionTask.stage, "DONE"));
    }
    if (isStaff) {
      const staffCond = or(
        isNull(ProductionTask.assignedToUserId),
        staffUserId ? eq(ProductionTask.assignedToUserId, staffUserId) : undefined,
      );
      if (staffCond) conds.push(staffCond);
    }
    if (orderIdFilter) conds.push(inArray(ProductionTask.orderId, orderIdFilter));
    const where = conds.length > 0 ? and(...conds) : undefined;

    const rawTasks = await db.query.ProductionTask.findMany({
      where,
      orderBy: (t, { desc, asc }) => [desc(t.priority), asc(t.createdAt)],
      limit: limitParam + 1,
      offset: offsetParam,
      with: {
        order: {
          // Allowlist kolom order (courierNotes untuk triase workshop + resi
          // untuk status kirim; kolom task dueDate/priority ikut default select).
          columns: {
            id: true,
            orderNumber: true,
            status: true,
            deliveryMethod: true,
            totalIdr: true,
            courierNotes: true,
            trackingNumber: true,
          },
          with: {
            // Allowlist PII minimal (id, nama, WA) — JANGAN user:true penuh.
            user: { columns: { id: true, name: true, phoneNumber: true } },
            items: {
              with: {
                design: true,
              },
            },
          },
        },
      },
    });
    const hasMore = rawTasks.length > limitParam;
    const tasks = hasMore ? rawTasks.slice(0, limitParam) : rawTasks;

    // Nama assignee (relasi tak ada di skema → lookup manual, allowlist nama saja).
    const assigneeIds = Array.from(
      new Set(tasks.map((t) => t.assignedToUserId).filter((v): v is string => Boolean(v))),
    );
    const assigneeMap = new Map<string, string | null>();
    if (assigneeIds.length > 0) {
      const users = await db.query.User.findMany({
        where: inArray(User.id, assigneeIds),
        columns: { id: true, name: true },
      });
      for (const u of users) assigneeMap.set(u.id, u.name);
    }
    const tasksOut = tasks.map((t) => ({
      ...t,
      assignee: t.assignedToUserId
        ? { id: t.assignedToUserId, name: assigneeMap.get(t.assignedToUserId) ?? null }
        : null,
    }));

    return NextResponse.json({
      success: true,
      tasks: tasksOut,
      hasMore,
      nextOffset: hasMore ? offsetParam + tasks.length : null,
    });
  } catch (error: any) {
    // JANGAN kembalikan data demo — menyesatkan operator. Gagal = 500 jujur.
    console.error("Admin production-tasks GET error:", error?.message);
    return NextResponse.json({ error: "Gagal memuat antrean produksi" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rl = await checkRateLimitAsync(`admin-tasks:ip:${ip}`, 120, 60);
    if (rl.isLimited)
      return NextResponse.json({ error: "Rate limited" }, { status: 429, headers: rateLimitHeaders(rl, 120) });

    // RBAC: selalu enforce di semua env (dev fail-open = WA palsu + stage palsu).
    let actorUserId: string | null = null;
    let isAdmin = false;
    let actorRole: Role = "PRODUCTION_STAFF";
    try {
      const { auth } = await import("@/lib/auth");
      const hdrs = await headers();
      const session = await auth.api.getSession({ headers: hdrs as any });
      let role = session?.user?.id
        ? await resolveFreshRole(session.user.id, (session.user as any)?.role)
        : undefined;
      let devId: string | undefined;

      if (!role && isDevOrTest()) {
        const devRole = req.cookies.get("kaos_dev_role")?.value;
        if (devRole && ["ADMIN", "SUPER_ADMIN", "PRODUCTION_STAFF"].includes(devRole)) {
          role = devRole;
          devId = req.cookies.get("kaos_dev_user_id")?.value || "dev-admin-id";
        }
      }

      if (!role) {
        return NextResponse.json({ error: "Unauthorized: silakan login" }, { status: 401 });
      }
      if (!["ADMIN", "SUPER_ADMIN", "PRODUCTION_STAFF"].includes(role)) {
        return NextResponse.json({ error: "Forbidden: insufficient role" }, { status: 403 });
      }
      actorUserId = (session?.user as any)?.id || devId || "dev-admin-id";
      isAdmin = role === "ADMIN" || role === "SUPER_ADMIN";
      actorRole = role as Role;
    } catch {
      return NextResponse.json({ error: "Unauthorized: silakan login" }, { status: 401 });
    }
    const body = await req.json().catch(() => ({}));
    const parsed = z.object({
      taskId: z.string().min(1).optional(),
      taskIds: z.array(z.string().min(1)).max(50, "Maksimal 50 task per batch").optional(),
      stage: z.enum(["DESIGN_PREP", "SCREEN_PRINT_SETUP", "PRINTING", "PRESSING", "QUALITY_CHECK", "PACKAGING", "DONE"]).optional(),
      notes: z.string().max(500).optional(),
      appendNotes: z.boolean().optional(),
      claim: z.boolean().optional(),
    }).refine((d) => Boolean(d.taskId || (d.taskIds && d.taskIds.length > 0)), {
      message: "taskId atau taskIds wajib diisi",
    }).safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.errors[0]?.message || "Invalid input" }, { status: 400 });
    }
    const { taskId, taskIds, stage, notes, appendNotes, claim } = parsed.data;

    // Batch update stage untuk banyak task (dipakai oleh Gang-Sheet Builder saat ekspor)
    if (taskIds && taskIds.length > 0) {
      if (!stage) {
        return NextResponse.json({ error: "stage wajib diisi" }, { status: 400 });
      }
      const uniqueIds = Array.from(new Set(taskIds));
      const failed: { taskId: string; reason: string }[] = [];

      // Preload integritas: kepemilikan + DONE-final dicek per task SEBELUM tulis.
      const preloaded = await db.query.ProductionTask.findMany({
        where: inArray(ProductionTask.id, uniqueIds),
        columns: { id: true, assignedToUserId: true, stage: true, orderId: true, notes: true },
      });
      const byId = new Map(preloaded.map((t) => [t.id, t]));
      const ownedIds: string[] = [];
      for (const tid of uniqueIds) {
        const cur = byId.get(tid);
        if (!cur) {
          failed.push({ taskId: tid, reason: "Task tidak ditemukan" });
          continue;
        }
        // Task milik operator lain + bukan ADMIN → skip per-task (failed[]),
        // JANGAN 403 buta yang menggagalkan seluruh batch.
        if (cur.assignedToUserId && cur.assignedToUserId !== actorUserId && !isAdmin) {
          failed.push({ taskId: tid, reason: "Task dipegang operator lain" });
          continue;
        }
        if (cur.stage === "DONE" && stage !== "DONE") {
          failed.push({ taskId: tid, reason: "Task DONE final — buat task baru bila perlu" });
          continue;
        }
        ownedIds.push(tid);
      }

      // Tolak bila order terminal (COMPLETED/CANCELLED/REFUNDED) atau
      // regresi SHIPPED → PRINTING.
      const batchOrderIds = Array.from(
        new Set(ownedIds.map((id) => byId.get(id)?.orderId).filter((v): v is string => Boolean(v))),
      );
      const batchOrders =
        batchOrderIds.length > 0
          ? await db.query.Order.findMany({
              where: inArray(Order.id, batchOrderIds),
              columns: { id: true, status: true, deliveryMethod: true, trackingNumber: true },
            })
          : [];
      const batchOrderById = new Map(batchOrders.map((o) => [o.id, o]));
      const passIds: string[] = [];
      for (const tid of ownedIds) {
        const cur = byId.get(tid);
        if (!cur) continue;
        const ord = batchOrderById.get(cur.orderId);
        if (!ord) {
          failed.push({ taskId: tid, reason: "Order task tidak ditemukan" });
          continue;
        }
        if (isTerminalStatus(ord.status)) {
          failed.push({ taskId: tid, reason: `Order ${ord.status} bersifat final dan tidak bisa diubah` });
          continue;
        }
        if (ord.status === "SHIPPED" && stage === "PRINTING") {
          failed.push({ taskId: tid, reason: "Regresi SHIPPED → PRINTING ditolak" });
          continue;
        }
        passIds.push(tid);
      }

      // QC blocking per order (PACKAGING/DONE wajib inspeksi LOLOS terbaru).
      const qcReasonByOrder = new Map<string, string>();
      if (stage === "PACKAGING" || stage === "DONE") {
        const checkOrderIds = Array.from(
          new Set(passIds.map((id) => byId.get(id)?.orderId).filter((v): v is string => Boolean(v))),
        );
        for (const oId of checkOrderIds) {
          const gate = await checkQcPass(oId);
          if (!gate.ok) qcReasonByOrder.set(oId, gate.reason);
        }
      }
      const finalIds: string[] = [];
      for (const tid of passIds) {
        const cur = byId.get(tid);
        if (!cur) continue;
        const blockReason = qcReasonByOrder.get(cur.orderId);
        if (blockReason) {
          failed.push({ taskId: tid, reason: blockReason });
          continue;
        }
        finalIds.push(tid);
      }

      const updateStatements = finalIds
        .map((tid) => {
          const cur = byId.get(tid);
          if (!cur) return null;
          const nextNotes = resolveTaskNotes(cur.notes, notes, appendNotes, actorUserId);
          return db
            .update(ProductionTask)
            .set({
              stage,
              ...(nextNotes !== undefined ? { notes: nextNotes } : {}),
              ...(stage === "DONE" ? { completedAt: new Date() } : {}),
            })
            .where(and(eq(ProductionTask.id, tid), eq(ProductionTask.stage, cur.stage)));
        })
        .filter((s): s is NonNullable<typeof s> => s !== null);
      if (updateStatements.length > 0) {
        await db.batch(updateStatements as [typeof updateStatements[0], ...typeof updateStatements]);
      }

      // Otomatis sinkronkan status order secara bertahap sesuai mesin transisi.
      const syncedOrderIds = Array.from(
        new Set(finalIds.map((id) => byId.get(id)?.orderId).filter((v): v is string => Boolean(v))),
      );
      if (stage === "SCREEN_PRINT_SETUP" || stage === "PRINTING" || stage === "PRESSING" || stage === "QUALITY_CHECK") {
        const desired =
          stage === "SCREEN_PRINT_SETUP"
            ? "IN_PRODUCTION_QUEUE"
            : stage === "QUALITY_CHECK"
            ? "QUALITY_CHECK"
            : "PRINTING";
        for (const oId of syncedOrderIds) {
          const ord = batchOrderById.get(oId);
          if (!ord) continue;
          let reached: string;
          try {
            reached = await advanceOrderThroughChain(oId, ord.status, desired, actorRole);
          } catch {
            continue;
          }
          await db.insert(OrderStatusEvent).values({
            id: nanoid(),
            orderId: oId,
            status: reached,
            note:
              desired === "IN_PRODUCTION_QUEUE"
                ? "Pesanan masuk antrean Gang Sheet produksi (batch)."
                : desired === "PRINTING"
                ? "Pesanan masuk antrean cetak mesin sablon DTF (batch gang-sheet)."
                : "Pesanan masuk pemeriksaan kualitas QC (batch).",
            actorUserId,
          });
        }
      } else if (stage === "PACKAGING" || stage === "DONE") {
        for (const oId of syncedOrderIds) {
          const ord = batchOrderById.get(oId);
          if (!ord) continue;
          const siblingTasks = await db.query.ProductionTask.findMany({
            where: (t, { eq }) => eq(t.orderId, oId),
            columns: { id: true, stage: true },
          });
          const allCompleted =
            siblingTasks.length > 0 && siblingTasks.every((t) => t.stage === "PACKAGING" || t.stage === "DONE");
          if (!allCompleted) continue;
          let nextStatus: string;
          let note: string;
          if (ord.deliveryMethod === "PICKUP") {
            nextStatus = "READY_TO_SHIP";
            note = "Produksi sablon selesai dan telah di-packing rapi (siap diambil di workshop).";
          } else if (ord.trackingNumber) {
            nextStatus = "SHIPPED";
            note = "Produksi sablon selesai dan telah di-packing rapi (siap dikirim).";
          } else {
            nextStatus = "READY_TO_SHIP";
            note = "Produksi selesai dan di-packing (siap kirim dari workshop).";
          }
          let reached: string;
          try {
            reached = await advanceOrderThroughChain(oId, ord.status, nextStatus, actorRole);
          } catch {
            continue;
          }
          await db.insert(OrderStatusEvent).values({
            id: nanoid(),
            orderId: oId,
            status: reached,
            note,
            actorUserId,
          });
        }
      }

      return NextResponse.json({ success: true, updatedCount: finalIds.length, stage, failed });
    }

    if (!taskId) {
      return NextResponse.json({ error: "taskId wajib diisi" }, { status: 400 });
    }

    // Ambil alih task ke diri sendiri (operator) — HANYA bila belum
    // dipegang siapa pun (assignedToUserId IS NULL). Klaim task yang sudah
    // dipegang = 409 (rebut-mencongkak antar operator merusak antrean).
    if (claim) {
      if (!actorUserId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      const [claimed] = await db
        .update(ProductionTask)
        .set({ assignedToUserId: actorUserId })
        .where(and(eq(ProductionTask.id, taskId), isNull(ProductionTask.assignedToUserId)))
        .returning({ id: ProductionTask.id });
      if (claimed) return NextResponse.json({ success: true, claimed: true });
      const existing = await db.query.ProductionTask.findFirst({
        where: (t, { eq }) => eq(t.id, taskId),
        columns: { id: true, assignedToUserId: true },
      });
      if (!existing) return NextResponse.json({ error: "Task tidak ditemukan" }, { status: 404 });
      return NextResponse.json({ error: "Task sudah dipegang operator lain" }, { status: 409 });
    }
    if (!stage) {
      return NextResponse.json({ error: "stage wajib diisi" }, { status: 400 });
    }
    // DONE final: tak bisa mundur (buat task baru / hubungi supervisor).
    const current = await db.query.ProductionTask.findFirst({
      where: (t, { eq }) => eq(t.id, taskId),
      columns: { id: true, stage: true, assignedToUserId: true, orderId: true, notes: true },
    });
    if (!current) {
      return NextResponse.json({ error: "Task tidak ditemukan" }, { status: 404 });
    }
    // Kepemilikan advance: task yang sudah di-claim hanya boleh dimajukan
    // pemiliknya (assignedToUserId) atau ADMIN (supervisi/reassign). Operator
    // lain → 403 agar tak saling menimpa stage. Task NULL (belum di-claim)
    // tetap boleh dimajukan seperti sekarang (alur claim terpisah di atas).
    if (current.assignedToUserId && current.assignedToUserId !== actorUserId && !isAdmin) {
      return NextResponse.json({ error: "Forbidden: task dipegang operator lain" }, { status: 403 });
    }
    if (current.stage === "DONE" && stage !== "DONE") {
      return NextResponse.json({ error: "Task DONE final — buat task baru bila perlu" }, { status: 400 });
    }
    const ord = await db.query.Order.findFirst({
      where: (t, { eq }) => eq(t.id, current.orderId),
      columns: { id: true, status: true, deliveryMethod: true, trackingNumber: true },
    });
    if (!ord) {
      return NextResponse.json({ error: "Order task tidak ditemukan" }, { status: 404 });
    }
    // Integritas order: status terminal final + regresi SHIPPED → PRINTING.
    if (isTerminalStatus(ord.status)) {
      return NextResponse.json(
        { error: `Order ${ord.status} bersifat final dan tidak bisa diubah` },
        { status: 400 },
      );
    }
    if (ord.status === "SHIPPED" && stage === "PRINTING") {
      return NextResponse.json({ error: "Regresi SHIPPED → PRINTING ditolak" }, { status: 400 });
    }
    // QC blocking: PACKAGING/DONE wajib inspeksi LOLOS terbaru (409).
    if (stage === "PACKAGING" || stage === "DONE") {
      const gate = await checkQcPass(current.orderId);
      if (!gate.ok) {
        return NextResponse.json({ error: gate.reason }, { status: 409 });
      }
    }

    const nextNotes = resolveTaskNotes(current.notes, notes, appendNotes, actorUserId);
    // Advance atomik: where(id + stage lama) — 0 baris = stage berubah di
    // tengah jalan (balapan antar operator) → 409, bukan overwrite buta.
    const [updatedTask] = await db
      .update(ProductionTask)
      .set({
        stage,
        ...(nextNotes !== undefined ? { notes: nextNotes } : {}),
        ...(stage === "DONE" ? { completedAt: new Date() } : {}),
      })
      .where(and(eq(ProductionTask.id, taskId), eq(ProductionTask.stage, current.stage)))
      .returning();
    if (!updatedTask) {
      return NextResponse.json({ error: "Task berubah di tengah jalan — muat ulang dulu" }, { status: 409 });
    }

    // Sinkronkan status Order secara bertahap sesuai mesin transisi (tanpa macet di PAYMENT_CONFIRMED).
    if (stage === "SCREEN_PRINT_SETUP" || stage === "PRINTING" || stage === "PRESSING" || stage === "QUALITY_CHECK") {
      const desired =
        stage === "SCREEN_PRINT_SETUP"
          ? "IN_PRODUCTION_QUEUE"
          : stage === "QUALITY_CHECK"
          ? "QUALITY_CHECK"
          : "PRINTING";
      let synced = false;
      let syncError: string | undefined;
      let finalStatus = ord.status;
      try {
        finalStatus = await advanceOrderThroughChain(ord.id, ord.status, desired, actorRole);
        synced = true;
      } catch (e: any) {
        if (e?.message === "CONFLICT") {
          return NextResponse.json({ error: "Status berubah, muat ulang dulu" }, { status: 409 });
        }
        syncError = e?.message;
      }
      await db.insert(OrderStatusEvent).values({
        id: nanoid(),
        orderId: ord.id,
        status: synced ? finalStatus : ord.status,
        note: synced
          ? desired === "IN_PRODUCTION_QUEUE"
            ? "Pesanan masuk antrean Gang Sheet produksi."
            : desired === "PRINTING"
            ? "Pesanan sedang dicetak / di-press sablon DTF."
            : "Pesanan masuk pemeriksaan kualitas (QC)."
          : `Task ${taskId} → ${stage} (status order ${ord.status} tertahan: ${syncError ?? "transisi tidak diizinkan"}).`,
        actorUserId,
      });
    } else if (stage === "PACKAGING" || stage === "DONE") {
      const siblingTasks = await db.query.ProductionTask.findMany({
        where: (t, { eq }) => eq(t.orderId, updatedTask.orderId),
        columns: { id: true, stage: true },
      });
      const allCompleted =
        siblingTasks.length > 0 && siblingTasks.every((t) => t.stage === "PACKAGING" || t.stage === "DONE");
      if (allCompleted) {
        let nextStatus: string;
        let note: string;
        if (ord.deliveryMethod === "PICKUP") {
          nextStatus = "READY_TO_SHIP";
          note = "Produksi sablon selesai dan telah di-packing rapi (siap diambil di workshop).";
        } else if (ord.trackingNumber) {
          nextStatus = "SHIPPED";
          note = "Produksi sablon selesai dan telah di-packing rapi (siap dikirim).";
        } else {
          nextStatus = "READY_TO_SHIP";
          note = "Produksi selesai dan di-packing (siap kirim dari workshop).";
        }
        try {
          const reached = await advanceOrderThroughChain(ord.id, ord.status, nextStatus, actorRole);
          await db.insert(OrderStatusEvent).values({
            id: nanoid(),
            orderId: ord.id,
            status: reached,
            note,
            actorUserId,
          });
        } catch (e: any) {
          if (e?.message === "CONFLICT") {
            return NextResponse.json({ error: "Status berubah, muat ulang dulu" }, { status: 409 });
          }
          await db.insert(OrderStatusEvent).values({
            id: nanoid(),
            orderId: ord.id,
            status: ord.status,
            note: `Task ${taskId} → ${stage} (sinkronisasi status tertahan: ${e?.message ?? "transisi tidak diizinkan"}).`,
            actorUserId,
          });
        }
      } else {
        const doneCount = siblingTasks.filter((t) => t.stage === "PACKAGING" || t.stage === "DONE").length;
        await db.insert(OrderStatusEvent).values({
          id: nanoid(),
          orderId: ord.id,
          status: ord.status,
          note: `Task ${taskId} → ${stage} (${doneCount}/${siblingTasks.length} task selesai).`,
          actorUserId,
        });
      }

      // PENGHEMATAN KUOTA FONNTE: Update status sablon dicatat di OrderStatusEvent
      // dan tampil realtime di invoice web serta aplikasi mobile.
    } else {
      await db.insert(OrderStatusEvent).values({
        id: nanoid(),
        orderId: ord.id,
        status: ord.status,
        note: `Task ${taskId} maju ke ${stage}.`,
        actorUserId,
      });
    }

    const fullTask = await db.query.ProductionTask.findFirst({
      where: (t, { eq }) => eq(t.id, taskId),
      // Allowlist PII minimal (id, nama, WA) — JANGAN user:true penuh.
      with: {
        order: { with: { user: { columns: { id: true, name: true, phoneNumber: true } }, items: true } },
      },
    });
    const order = fullTask?.order;
    if (!order) {
      return NextResponse.json({ error: "Order task tidak ditemukan" }, { status: 404 });
    }
    const assigneeId = updatedTask.assignedToUserId;
    let assignee: { id: string; name: string | null } | null = null;
    if (assigneeId) {
      const u = await db.query.User.findFirst({
        where: (t, { eq }) => eq(t.id, assigneeId),
        columns: { id: true, name: true },
      });
      assignee = u ? { id: u.id, name: u.name } : { id: assigneeId, name: null };
    }
    const taskWithOrder = { ...updatedTask, order, assignee };

    return NextResponse.json({ success: true, task: taskWithOrder });
  } catch (error: any) {
    console.error("Update task error:", error);
    return NextResponse.json({ error: error?.message || "Failed to update task" }, { status: 500 });
  }
}
