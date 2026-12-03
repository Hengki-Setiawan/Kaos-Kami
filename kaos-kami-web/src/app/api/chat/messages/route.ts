import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { ChatMessage, UserPresence } from "@/lib/drizzle-schema";
import { eq, or, and, asc, desc, inArray } from "drizzle-orm";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";
import { resolveFreshRole } from "@/lib/security/authGuard";
import { safeJsonArray } from "@/lib/json";

export const dynamic = "force-dynamic";

// Guest chat memakai ID acak `guest_<8-32 alfanumerik>` yang dibuat klien.
// Validasi format ini mencegah IDOR: tanpa validasi, siapa pun bisa mengirim
// `guestId=<userId korban>` atau `senderId=<userId>` dan membaca/menulis chat
// milik akun lain.
const GUEST_ID_RE = /^guest_[a-z0-9]{8,32}$/;

function sanitizeText(str: string): string {
  return str
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .trim();
}

/**
 * Lampiran chat hanya boleh dari storage sendiri atau data-URI gambar raster.
 * Tanpa allow-list, pelanggan bisa menempel URL pelacak pihak ketiga yang
 * dimuat browser admin (kebocoran IP admin).
 */
function isAllowedAttachment(url: string): boolean {
  if (/^data:image\/(png|jpeg|webp);base64,/i.test(url)) return true;
  if (!/^https:\/\//i.test(url)) return false;
  const bases = [
    (process.env.R2_PUBLIC_URL || "").replace(/\/+$/, ""),
    (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, ""),
  ].filter(Boolean);
  return bases.some((base) => url.startsWith(`${base}/`));
}

export async function GET(req: NextRequest) {
  try {
    const rl = await checkRateLimitAsync(`chat:read:ip:${getClientIp(req)}`, 120, 60);
    if (rl.isLimited) {
      return NextResponse.json(
        { error: "Terlalu banyak permintaan." },
        { status: 429, headers: rateLimitHeaders(rl, 120) }
      );
    }

    const session = await auth.api.getSession({ headers: req.headers }).catch(() => null);
    const user = session?.user;
    const url = new URL(req.url);
    const rawGuestId = (url.searchParams.get("guestId") || "").trim().toLowerCase();
    const guestId = GUEST_ID_RE.test(rawGuestId) ? rawGuestId : null;
    const targetUserId = url.searchParams.get("userId");
    const shouldMarkRead = url.searchParams.get("markRead") === "1";

    if (!user?.id && !guestId) {
      return NextResponse.json({ error: "Silakan sertakan identitas akun atau guestId." }, { status: 401 });
    }

    const role = user?.id
      ? await resolveFreshRole(user.id, (user as any)?.role)
      : "CUSTOMER";
    const isAdmin = user?.id ? ["ADMIN", "SUPER_ADMIN", "PRODUCTION_STAFF"].includes(role) : false;

    let messages = [];

    if (isAdmin && targetUserId) {
      // Admin membaca percakapan dengan pelanggan / tamu tertentu (ambil 150 TERBARU lalu balik urutan kronologis)
      messages = (
        await db.query.ChatMessage.findMany({
          where: (t, { or, eq }: any) =>
            or(
              and(eq(t.senderId, targetUserId), eq(t.senderRole, "CUSTOMER")),
              eq(t.receiverId, targetUserId),
              and(eq(t.senderId, targetUserId), eq(t.senderRole, "BOT"))
            ),
          orderBy: (t, { desc }: any) => desc(t.createdAt),
          limit: 150,
        })
      ).reverse();

      // Tandai pesan dari customer sebagai sudah dibaca
      const unreadIds = messages
        .filter((m: any) => m.senderRole === "CUSTOMER" && !m.isRead)
        .map((m: any) => m.id);

      if (unreadIds.length > 0) {
        await db
          .update(ChatMessage)
          .set({ isRead: true })
          .where(inArray(ChatMessage.id, unreadIds));
      }
    } else {
      // Pelanggan atau Tamu membaca percakapan pribadinya (ambil 150 TERBARU lalu urut kronologis)
      const uid = user?.id || (guestId as string);
      messages = (
        await db.query.ChatMessage.findMany({
          where: (t, { or, eq }: any) =>
            or(
              eq(t.senderId, uid),
              eq(t.receiverId, uid)
            ),
          orderBy: (t, { desc }: any) => desc(t.createdAt),
          limit: 150,
        })
      ).reverse();

      // Tandai sudah dibaca HANYA jika widget chat benar-benar dibuka user (markRead=1)
      if (shouldMarkRead) {
        const unreadIds = messages
          .filter((m: any) => m.senderId !== uid && !m.isRead)
          .map((m: any) => m.id);

        if (unreadIds.length > 0) {
          await db
            .update(ChatMessage)
            .set({ isRead: true })
            .where(inArray(ChatMessage.id, unreadIds));
        }
      }
    }

    return NextResponse.json({
      success: true,
      items: messages.map((m: any) => ({
        id: m.id,
        senderId: m.senderId,
        senderName: m.senderName,
        senderRole: m.senderRole,
        receiverId: m.receiverId,
        orderId: m.orderId,
        content: m.content,
        attachments: safeJsonArray<string>(m.attachments),
        isRead: Boolean(m.isRead),
        createdAt: m.createdAt,
      })),
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Gagal memuat pesan chat" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await auth.api.getSession({ headers: req.headers }).catch(() => null);
    const user = session?.user;
    const body = await req.json().catch(() => null);
    const rawGuestId = typeof body?.guestId === "string" ? body.guestId.trim().toLowerCase() : "";
    const guestId = GUEST_ID_RE.test(rawGuestId) ? rawGuestId : null;

    if (!user?.id && !guestId) {
      return NextResponse.json({ error: "Identitas pengirim (user atau guestId) wajib disertakan." }, { status: 401 });
    }

    const effectiveUserId = user?.id || guestId!;

    // 1. Honeypot check: anti-bot spam senyap tanpa popup captcha mengganggu
    if (typeof body?.website_hp === "string" && body.website_hp.trim().length > 0) {
      return NextResponse.json({
        success: true,
        message: {
          id: `chat_hp_${Date.now()}`,
          senderId: effectiveUserId,
          senderName: "Pelanggan",
          senderRole: "CUSTOMER",
          receiverId: null,
          orderId: null,
          content: "Pesan terkirim.",
          attachments: [],
          isRead: true,
          createdAt: new Date().toISOString(),
        },
      });
    }

    // 2. Proteksi spam khusus Laporan Kendala/Bug: maksimal 5 laporan per menit
    const isReport = Boolean(
      body?.isReport ||
      (typeof body?.content === "string" && body.content.startsWith("[LAPORAN KENDALA"))
    );

    if (isReport) {
      const reportRl = await checkRateLimitAsync(`chat:report:${effectiveUserId}`, 5, 60);
      if (reportRl.isLimited) {
        return NextResponse.json(
          { error: "Batas 5 laporan per menit tercapai. Mohon tunggu beberapa detik sebelum mengirim laporan baru." },
          { status: 429, headers: rateLimitHeaders(reportRl, 5) }
        );
      }
    }

    // Rate limiter umum chat obrolan: 20 per menit (agar obrolan santai CS tidak terhambat)
    const rl = await checkRateLimitAsync(`chat:send:${effectiveUserId}`, 20, 60);
    if (rl.isLimited) {
      return NextResponse.json(
        { error: "Pesan terkirim terlalu cepat. Tunggu beberapa detik." },
        { status: 429, headers: rateLimitHeaders(rl, 20) }
      );
    }

    if (!body || typeof body.content !== "string") {
      return NextResponse.json({ error: "Konten pesan wajib diisi." }, { status: 400 });
    }

    const content = sanitizeText(body.content);
    if (content.length === 0) {
      return NextResponse.json({ error: "Konten pesan tidak boleh kosong." }, { status: 400 });
    }
    if (content.length > 2000) {
      return NextResponse.json({ error: "Pesan maksimal 2000 karakter." }, { status: 400 });
    }

    // Validasi & sanitize attachments (maksimal 5 URL gambar/screenshot bukti)
    let sanitizedAttachments: string[] | null = null;
    if (Array.isArray(body?.attachments)) {
      const filtered = body.attachments
        .filter((u: any) => typeof u === "string" && isAllowedAttachment(u))
        .slice(0, 5);
      if (filtered.reduce((n: number, u: string) => n + u.length, 0) > 3_000_000) {
        return NextResponse.json(
          { error: "Total lampiran terlalu besar (maks 3MB)." },
          { status: 413 }
        );
      }
      if (filtered.length > 0) {
        sanitizedAttachments = filtered;
      }
    }

    const role = user?.id
      ? await resolveFreshRole(user.id, (user as any)?.role)
      : "CUSTOMER";
    const isAdmin = user ? ["ADMIN", "SUPER_ADMIN", "PRODUCTION_STAFF"].includes(role) : false;
    const now = new Date();
    const msgId = `chat_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    let receiverId: string | null = null;
    let senderRole = "CUSTOMER";
    let senderName = user?.name || (guestId ? `Tamu #${guestId.slice(-4)}` : "Pelanggan");

    if (isAdmin) {
      senderRole = "ADMIN";
      senderName = "Kamito / Tim Workshop";
      receiverId = body.receiverId || body.recipientId || null;
      if (!receiverId) {
        return NextResponse.json({ error: "ID penerima pelanggan wajib diisi untuk balasan admin." }, { status: 400 });
      }
    } else {
      senderRole = "CUSTOMER";
      receiverId = null; // Menuju tim admin workshop
    }

    // Periksa apakah ini pesan pertama dari customer / tamu
    let isFirstUserMessage = false;
    if (!isAdmin) {
      const prevCount = await db.query.ChatMessage.findFirst({
        where: (t, { eq }: any) => eq(t.senderId, effectiveUserId),
      });
      if (!prevCount) {
        isFirstUserMessage = true;
      }
    }

    // Masukkan pesan ke database
    await db.insert(ChatMessage).values({
      id: msgId,
      senderId: effectiveUserId,
      senderName,
      senderRole,
      receiverId,
      orderId: body.orderId || null,
      content,
      attachments: sanitizedAttachments ? JSON.stringify(sanitizedAttachments) : null,
      isRead: false,
      createdAt: now,
      updatedAt: now,
    });

    // Otomatis kirim sambutan ramah dari Kamito bila ini pesan pertama kali
    if (isFirstUserMessage) {
      const botMsgId = `chat_bot_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const botTime = new Date(now.getTime() + 1000);
      await db.insert(ChatMessage).values({
        id: botMsgId,
        senderId: "kamito_mascot",
        senderName: "Kamito (CS Kaos Kami)",
        senderRole: "BOT",
        receiverId: effectiveUserId,
        orderId: body.orderId || null,
        content: "Halo! Pesan kamu sudah Kamito terima dan diteruskan langsung ke tim workshop Kaos Kami. Silakan tinggalkan pertanyaanmu seputar sablon DTF, bahan kaos, atau konsultasi desain ya!",
        attachments: null,
        isRead: false,
        createdAt: botTime,
        updatedAt: botTime,
      });
    }

    // Perbarui presence pengirim
    await db
      .insert(UserPresence)
      .values({
        userId: effectiveUserId,
        userName: senderName,
        role: role,
        lastSeenAt: now,
        isOnline: true,
      })
      .onConflictDoUpdate({
        target: UserPresence.userId,
        set: {
          lastSeenAt: now,
          isOnline: true,
          userName: senderName,
        },
      });

    return NextResponse.json({
      success: true,
      message: {
        id: msgId,
        senderId: effectiveUserId,
        senderName,
        senderRole,
        receiverId,
        orderId: body.orderId || null,
        content,
        attachments: sanitizedAttachments || [],
        isRead: false,
        createdAt: now.toISOString(),
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Gagal mengirim pesan" }, { status: 500 });
  }
}
