import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { nanoid } from "nanoid";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { withBusyRetry } from "@/lib/dbRetry";
import { siteUrl } from "@/lib/siteUrl";
import { Address, ApparelCategory, Design, Order, OrderItem, OrderStatusEvent, Payment, User, Verification } from "@/lib/drizzle-schema";
import { calculate6VariablePrice, materialFinishToPricing } from "@/lib/pricingEngine";
import { PRODUCT_COLORS, APPAREL_CATALOG, type ApparelType } from "@/lib/constants";
// Alur pembayaran: charge via POST /api/orders/[id]/request-payment.
// Provider pembayaran diimpor di route tersebut (lihat request-payment/route.ts).
import { hashOtp } from "@/lib/otp";
// Kebijakan Fonnte owner 20 Sep 2026: HANYA OTP — route ini tak kirim WA lain.
import { MAKASSAR_DELIVERY_OPTIONS, MAKASSAR_SUBDISTRICTS, PRODUCTION_TURNAROUND_OPTIONS } from "@/lib/shipping/deliveryOptions";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { DecalLayerSchema, ApparelSlugSchema, CheckoutMasterMapSchema } from "@/lib/schemas/design";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";
import { uploadBase64ToR2 } from "@/lib/r2";
import { maskPhone } from "@/lib/mask";
import { isDevOrTest } from "@/lib/envMode";

/**
 * Arsip mobile: hosting-kan decal base64 ke R2 server-side (paritas web).
 * Best-effort — gagal → simpan apa adanya, checkout tetap sukses.
 */
async function archiveDecalsToR2(decals: any[], tag: string): Promise<any[]> {
  try {
    return await Promise.all(
      (decals || []).map(async (d: any, idx: number) => {
        if (typeof d?.url === "string" && d.url.startsWith("data:image")) {
          try {
            const up = await uploadBase64ToR2(
              d.url,
              `decals/m-checkout-${tag}-${idx}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.png`
            );
            if (up.success && up.url) return { ...d, url: up.url, r2Key: up.key };
          } catch {}
        }
        return d;
      })
    );
  } catch {
    return decals;
  }
}

const MobileItemSchema = z.object({
  // K-B: alias legacy "jacket"→"shirt" dinormalisasi preprocess (APK lama tetap jalan).
  apparelSlug: ApparelSlugSchema,
  fabricThicknessSlug: z
    .enum(["combed-30s", "combed-24s", "combed-20s", "combed-16s", "french-terry-380"])
    .optional(),
  // K-F: finish visual → server turunkan kain fail-closed.
  // Kompat: legacy `isAcidWash` (nonaktif Sep 2026) SENGAJA tak dideklarasi —
  // Zod strip unknown key → APK lama tetap lolos, tanpa surcharge.
  materialFinishSlug: z.string().max(40).optional(),
  colorHex: z.string().regex(/^#([0-9A-Fa-f]{3,6})$/),
  colorName: z.string().min(1).max(40),
  size: z.string().min(1).max(10),
  quantity: z.number().int().positive().max(500),
  decals: z.array(DecalLayerSchema).max(10).default([]),
  title: z.string().max(80).optional(),
  // K2: master produksi mobile (opsional, map side→https + decal:<id>→https).
  // APK lama tanpa field ini tetap lolos (opsional); bila ada wajib https.
  masterAssetUrl: CheckoutMasterMapSchema,
});

const MAX_MOBILE_CHECKOUT_RAW_BYTES = 2 * 1024 * 1024;

const MobileCheckoutSchema = z.object({
  recipientName: z.string().min(2).max(100),
  phoneNumber: z
    .string()
    .min(10)
    .max(16)
    .regex(/^(\+62|62|0)8[1-9][0-9]{6,10}$/, "Nomor WhatsApp tidak valid"),
  email: z.string().email().optional().or(z.literal("")),
  deliveryMethod: z.enum(["PICKUP", "FREE_MAKASSAR", "EXPEDITION_MANUAL"]),
  district: z.string().max(80).optional(),
  destinationCity: z.string().max(80).optional(),
  expeditionZoneId: z.string().max(64).optional(),
  destinationPostalCode: z.string().regex(/^\d{5}$/).optional(),
  expeditionCourier: z.string().max(32).optional(),
  expeditionService: z.string().max(64).optional(),
  fullAddress: z.string().min(5).max(500),
  courierNotes: z.string().max(500).optional(),
  // QRIS ONLY (keputusan owner Sep 2026: sablon lunas-dulu, fee 0,7%).
  // Nilai lain DITOLAK 400 (bukan collapse diam-diam).
  paymentMethod: z.enum(["QRIS", "SP"]).optional(),
  couponCode: z.string().max(32).optional(),
  turnaroundTier: z.enum(["REGULER", "EXPRESS_24H"]).default("REGULER").optional(),
  // P0-3/P0-4 paritas web: bukti OTP WA + token anti-bot (keduanya opsional di
  // skema, tapi gerbang server mewajibkan OTP; Turnstile wajib bila secret ada).
  otpCode: z.string().max(32).optional(),
  turnstileToken: z.string().max(2048).optional(),
  items: z.array(MobileItemSchema).min(1).max(20),
});

/**
 * M10.2 — POST /api/mobile/orders/checkout
 * Checkout ringkas untuk aplikasi Capacitor: validasi Zod + re-hitung server-side
 * (jangan percaya total dari HP) + validasi pembayaran seperti web checkout.
 */
export async function POST(req: NextRequest) {
  let idemKey: string | null = null;
  let idemSealed = false;
  const releaseIdemClaim = async () => {
    if (idemKey && !idemSealed) {
      const idemId: string = idemKey;
      await db.delete(Verification).where(eq(Verification.identifier, idemId)).catch(() => {});
    }
  };
  try {
    const ip = getClientIp(req);
    const rl = await checkRateLimitAsync(`m-checkout:ip:${ip}`, 5, 60);
    if (rl.isLimited) {
      return NextResponse.json(
        { error: `Terlalu banyak transaksi. Tunggu ${rl.resetSeconds} detik.` },
        { status: 429, headers: rateLimitHeaders(rl, 5) }
      );
    }

    // Kebijakan akses: tamu wajib login untuk checkout.
    // Gate sesi di awal (sebelum idem/validasi) — 401 konsisten.
    // Mobile Capacitor meneruskan cookie sesi ke API ini; tanpa sesi = 401.
    let sessionUser: any = null;
    try {
      const { auth } = await import("@/lib/auth");
      const session = await auth.api.getSession({ headers: req.headers });
      if (session?.user?.id) {
        sessionUser = await db.query.User.findFirst({
          where: (t, { eq }) => eq(t.id, session.user.id),
        });
      }
    } catch {}
    if (!sessionUser) {
      return NextResponse.json(
        { error: "Login dulu untuk memesan (tamu tidak bisa order)." },
        { status: 401 }
      );
    }

    // P0-2 IDEMPOTENCY (paritas web checkout): dedupe via header
    // Idempotency-Key di tabel Verification (`idem:checkout:<key>` → orderId,
    // expiry 24 jam). Verification.identifier sudah UNIQUE, jadi klaim di
    // bawah memakai INSERT-first; dua request paralel tidak bisa sama-sama
    // menang.
    const rawIdemKey = (req.headers.get("idempotency-key") || "").trim();
    if (/^[A-Za-z0-9\-_.:]{8,128}$/.test(rawIdemKey)) {
      idemKey = `idem:checkout:${rawIdemKey}`;
      const replayId: string = idemKey;
      const prior = await db.query.Verification.findFirst({
        where: (t, { eq }) => eq(t.identifier, replayId),
        orderBy: (t, { desc }) => desc(t.createdAt),
      });
      if (prior && new Date() <= prior.expiresAt) {
        if (prior.value.startsWith("claim:")) {
          return NextResponse.json(
            { error: "Permintaan checkout sama sedang diproses. Tunggu sebentar lalu coba lagi." },
            { status: 409 }
          );
        }
        const priorOrder = await db.query.Order.findFirst({
          where: (t, { eq }) => eq(t.id, prior.value),
        });
        return NextResponse.json(
          {
            error: "Checkout ini sudah diproses (Idempotency-Key sama) — tidak dibuat order ganda.",
            orderId: prior.value,
            orderNumber: priorOrder?.orderNumber,
            invoiceUrl: `${siteUrl()}/orders/${prior.value}`,
          },
          { status: 409 }
        );
      }
      if (prior) {
        await db.delete(Verification).where(eq(Verification.identifier, replayId)).catch(() => {});
      }
    }

    // Alur checkout: order masuk DESIGN_REVIEW tanpa charge.
    // Charge dibuat saat user membayar via POST /api/orders/[id]/request-payment
    // (setelah persetujuan admin). Order tanpa secret tetap masuk antrean review.

    const rawBody = await req.text();
    // Cap body mentah dulu (paritas web: anti OOM sebelum Zod).
    if (rawBody.length > MAX_MOBILE_CHECKOUT_RAW_BYTES) {
      return NextResponse.json({ error: "Payload terlalu besar (maks 2MB)" }, { status: 413 });
    }
    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: "JSON tidak valid" }, { status: 400 });
    }
    const validation = MobileCheckoutSchema.safeParse(parsedBody);
    if (!validation.success) {
      return NextResponse.json({ error: validation.error.errors[0]?.message }, { status: 400 });
    }
    const { recipientName, phoneNumber, email, deliveryMethod, district, destinationCity, expeditionZoneId, destinationPostalCode, expeditionCourier, expeditionService, fullAddress, courierNotes, couponCode, turnaroundTier, items, turnstileToken } =
      validation.data;

    // OTP SEKALI SEUMUR HIDUP (paritas web, owner 20 Sep 2026): HANYA untuk
    // akun login ini — nomor body harus cocok milik akun + phoneVerified.
    // Nomor baru wajib lolos OTP di bawah (aturan lifetime tetap, JANGAN ubah).
    let lifetimeVerified = false;
    try {
      const cleanOrderDigits = phoneNumber.replace(/[^0-9]/g, "").replace(/^0/, "62");
      const cleanUserDigits = ((sessionUser as any)?.phoneNumber || "").replace(/[^0-9]/g, "").replace(/^0/, "62");
      lifetimeVerified =
        Boolean((sessionUser as any)?.phoneVerified) &&
        Boolean((sessionUser as any)?.phoneNumber) &&
        cleanUserDigits === cleanOrderDigits;
    } catch {}

    // P0-3 GUARD FREE_MAKASSAR (paritas web): kecamatan wajib & whitelist kota.
    if (deliveryMethod === "FREE_MAKASSAR") {
      const pickedDistrict = (district || "").trim();
      if (!pickedDistrict) {
        return NextResponse.json(
          { error: "Kecamatan wajib diisi untuk pengiriman antar gratis Makassar" },
          { status: 400 }
        );
      }
      if (!MAKASSAR_SUBDISTRICTS.includes(pickedDistrict)) {
        return NextResponse.json(
          {
            error: `Kecamatan "${pickedDistrict}" di luar jangkauan antar gratis. Pilih kecamatan se-Kota Makassar atau metode pengiriman lain.`,
          },
          { status: 400 }
        );
      }
    }

    // M1 mobile (Sep 2026): verifikasi Turnstile DITUNDA hingga setelah
    // gerbang OTP di bawah — APK (CheckoutSheet) tak kirim turnstileToken.
    // Bila OTP LOLOS (nomor WA terverifikasi via Fonnte = proof-of-human
    // yang lebih kuat dari Turnstile + user sudah bayar biaya OTP), Turnstile
    // DILEWATI (hemat, risiko spam rendah: tiap checkout butuh nomor WA
    // valid + kode 6-digit satu-pakai + owner-match).
    // Bila OTP DIBYPASS via CHECKOUT_OTP_REQUIRED=false (darurat Fonnte),
    // Turnstile TETAP wajib (fail-closed, lihat blok pasca-OTP).
    // Route WEB tak diubah (milik agen lain).

    // Paritas web checkout: tolak apparel belum bisa dipesan
    // (cap/pants/shorts) dengan 400 JUJUR — SEBELUM hitung harga / tulis order.
    for (const item of items) {
      const opt = APPAREL_CATALOG[(item as any).apparelSlug as ApparelType];
      if (!opt?.orderable) {
        const reason = !opt
          ? `Apparel "${(item as any).apparelSlug}" tidak dikenal.`
          : !opt.mockupEnabled
            ? `${opt.name} belum tersedia — mockup 3D maupun pemesanan SEGERA hadir.`
            : `${opt.name} belum bisa dipesan — mockup 3D-nya bisa dicoba di studio, tapi pemesanan SEGERA dibuka.`;
        return NextResponse.json(
          { error: `${reason} Keluarkan item ini lalu checkout ulang.` },
          { status: 400 }
        );
      }
    }

    let subtotalIdr = 0;
    const validatedItems: any[] = [];
    for (const item of items) {
      const matchedColor = PRODUCT_COLORS.find(
        (c) => c.hex.toLowerCase() === item.colorHex.toLowerCase()
      );
      // Acid-wash NONAKTIF Sep 2026: legacy `isAcidWash` / finish
      // "acid-wash" diabaikan (tanpa surcharge, tanpa 400).
      const finishPricing = materialFinishToPricing(item.materialFinishSlug);
      const pricing = calculate6VariablePrice({
        apparelSlug: item.apparelSlug,
        fabricThicknessSlug: item.fabricThicknessSlug ?? finishPricing.fabricThicknessSlug,
        size: item.size,
        colorHex: item.colorHex,
        isSpecialPigment: !!matchedColor?.isSpecialPigment,
        decals: item.decals || [],
        quantity: item.quantity,
      });
      subtotalIdr += pricing.totalPriceIdr;
      validatedItems.push({ ...item, unitPriceIdr: pricing.unitPriceIdr, lineTotalIdr: pricing.totalPriceIdr });
    }

    const delivery = MAKASSAR_DELIVERY_OPTIONS.find((d) => d.method === deliveryMethod);
    // Ongkir (keputusan owner #20=A, 23 Okt 2026): TANPA live API pihak ketiga.
    // Urutan: Master Database 514 kota/kabupaten → tabel zona.
    let shippingIdr = delivery?.costIdr || 0;
    let expeditionLabel = "";
    if (deliveryMethod === "EXPEDITION_MANUAL") {
      const totalQty = validatedItems.reduce((a: number, it: any) => a + (it.quantity || 0), 0);
      const weightGrams = Math.max(250, totalQty * 250);
      let resolved = false;
      // P0-3 STRICT (paritas web): pilihan kurir/layanan eksplisit WAJIB ada
      // di tarif master — JANGAN silent-fallback ke kurir lain.
      const wantCourier = (expeditionCourier || "").trim();
      const wantService = (expeditionService || "").trim();
      const wantSpecific = !!(wantCourier || wantService);

      const { calculateMasterCourierRates } = await import("@/lib/shipping/masterShippingRates");
      const masterQuote = calculateMasterCourierRates(
        destinationCity || district || destinationPostalCode || "",
        weightGrams
      );
      if (masterQuote && masterQuote.rates.length > 0) {
        const pick = wantSpecific
          ? masterQuote.rates.find(
              (r) =>
                (!wantCourier || r.courierCode === wantCourier) &&
                (!wantService || r.serviceCode === wantService)
            )
          : masterQuote.rates[0]!;
        if (!pick) {
          return NextResponse.json(
            {
              error: `Kurir/layanan yang dipilih (${[wantCourier, wantService].filter(Boolean).join(" ")}) tidak tersedia untuk tujuan ${masterQuote.city.city}. Pilih dari daftar tarif terbaru lalu checkout ulang.`,
            },
            { status: 400 }
          );
        }
        shippingIdr = pick.costIdr;
        expeditionLabel = `${pick.courierName} ${pick.serviceName} ke ${masterQuote.city.city} (est. ${pick.etdText})`;
        resolved = true;
      }

      if (!resolved) {
        const { resolveExpeditionCost } = await import("@/lib/shipping/zones");
        const resolvedZone = await resolveExpeditionCost({ zoneId: expeditionZoneId, city: destinationCity || district });
        shippingIdr = resolvedZone.costIdr;
        if (resolvedZone.zone) {
          expeditionLabel = `Ekspedisi ${resolvedZone.zone.courier} ${resolvedZone.zone.service} ke ${resolvedZone.zone.city} (est. ${resolvedZone.zone.etdLabel})`;
        }
      }
    }
    // B3: validasi kupon READ-ONLY + hitung total SEBELUM gerbang OTP (paritas
    // web) — OTP satu-pakai tak hangus bila kupon invalid / total di luar
    // batas. Reservasi kuota (consumeCoupon, tulis) tetap SESUDAH klaim.
    let discountIdr = 0;
    let appliedCoupon: string | null = null;
    if (couponCode?.trim()) {
      try {
        const { validateCoupon } = await import("@/lib/coupons");
        const c = await validateCoupon(couponCode, subtotalIdr);
        discountIdr = c.discountIdr;
        appliedCoupon = c.code;
      } catch (couponErr: any) {
        return NextResponse.json({ error: couponErr?.message || "Kupon tidak valid" }, { status: 400 });
      }
    }
    const selectedTurnaround = PRODUCTION_TURNAROUND_OPTIONS.find((t) => t.tier === turnaroundTier);
    const turnaroundSurchargeIdr = selectedTurnaround?.surchargeIdr || 0;
    const totalIdr = subtotalIdr - discountIdr + shippingIdr + turnaroundSurchargeIdr;
    // Paritas web: batas wajar transaksi tunggal (audit).
    if (!Number.isSafeInteger(totalIdr) || totalIdr < 10000 || totalIdr > 500_000_000) {
      return NextResponse.json({ error: "Total transaksi di luar batas wajar" }, { status: 400 });
    }
    // Kill-switch darurat CHECKOUT_OTP_REQUIRED="false" → lewati gerbang OTP
    // (dipakai saat Fonnte mati). RISIKO: bypass OTP = order fiktif mungkin
    // (nomor WA tak terverifikasi) — aktifkan hanya sementara saat darurat.
    // P0-3 GERBANG OTP (paritas web/repay): SETELAH semua 400 validasi murah,
    // SEBELUM tulis apa pun. Kode 6 digit dari /api/auth/send-otp → hashOtp +
    // expiry + owner-match (nomor bukti == nomor pemesan) + satu-pakai.
    // INTEGRASI WAJIB: APK harus kirim otpCode — tanpa itu checkout 401.
    // M1: flag bukti-human OTP — true hanya bila kode 6-digit terverifikasi
    // (hash + expiry + owner-match) di bawah. Dipakai gerbang Turnstile
    // pasca-OTP: OTP lolos → Turnstile dilewati; OTP dibypass darurat →
    // Turnstile tetap wajib.
    let mobileOtpVerified = false;
    let otpVerifiedFresh = false;
    if (process.env.CHECKOUT_OTP_REQUIRED === "false") {
      console.warn("[m-checkout] CHECKOUT_OTP_REQUIRED=false — gerbang OTP DILEWATI (mode darurat)");
    } else if (lifetimeVerified) {
      console.log(`[m-checkout] Nomor ${maskPhone(phoneNumber)} sudah phoneVerified — gerbang OTP dilewati.`);
      mobileOtpVerified = true;
    } else {
    const otpRaw =
      (parsedBody as any)?.otpCode ??
      (parsedBody as any)?.code ??
      (parsedBody as any)?.otp ??
      (parsedBody as any)?.otpToken ??
      (parsedBody as any)?.proof;
    const otpParsed = z
      .object({
        phoneNumber: z.string().min(9).max(20),
        otp: z.string().regex(/^\d{6}$/),
      })
      .safeParse({
        phoneNumber: (parsedBody as any)?.phoneNumber,
        otp: typeof otpRaw === "string" ? otpRaw : "",
      });
    if (!otpParsed.success) {
      return NextResponse.json(
        {
          error:
            "Verifikasi OTP WA diperlukan. Minta kode via /api/auth/send-otp lalu kirim ulang dengan phoneNumber + otpCode milik nomor pemesan.",
        },
        { status: 401 }
      );
    }
    // I3 kanonis + A1 throttle per-nomor (tutup oracle tebak-OTP lintas IP).
    // Kunci `otp:` WAJIB kanonis — sama dengan send-otp agar kode ketemu.
    const { canonicalPhone } = await import("@/lib/phone");
    const cleanProofPhone = canonicalPhone(otpParsed.data.phoneNumber);
    const cleanOrderPhone = canonicalPhone(phoneNumber);
    if (!cleanProofPhone || !cleanOrderPhone) {
      return NextResponse.json({ error: "Nomor WA tidak valid" }, { status: 400 });
    }
    const otpGuess = await checkRateLimitAsync(`otp-check:phone:${cleanProofPhone || "unknown"}`, 6, 300);
    if (otpGuess.isLimited) {
      return NextResponse.json(
        { error: `Terlalu banyak tebakan OTP. Tunggu ${otpGuess.resetSeconds} detik lalu minta kode baru.` },
        { status: 429, headers: rateLimitHeaders(otpGuess, 6) }
      );
    }
    const otpRecord = await db.query.Verification.findFirst({
      where: (t, { and, eq }) =>
        and(eq(t.identifier, `otp:${cleanProofPhone}`), eq(t.value, hashOtp(otpParsed.data.otp))),
      orderBy: (t, { desc }) => desc(t.createdAt),
    });
    if (!otpRecord || new Date() > otpRecord.expiresAt) {
      return NextResponse.json({ error: "Kode OTP salah atau kadaluarsa" }, { status: 401 });
    }
    if (!cleanOrderPhone || cleanProofPhone !== cleanOrderPhone) {
      return NextResponse.json({ error: "OTP bukan milik nomor pemesan ini" }, { status: 403 });
    }
    await db.delete(Verification).where(eq(Verification.identifier, `otp:${cleanProofPhone}`)).catch(() => {});
    mobileOtpVerified = true;
    otpVerifiedFresh = true;
    } // end CHECKOUT_OTP_REQUIRED kill-switch (default wajib)

    // M1 mobile (Sep 2026): gerbang Turnstile PASCA-OTP (route MOBILE saja,
    // route web tak diubah). OTP LOLOS = nomor WA terverifikasi via Fonnte
    // (hash + expiry + owner-match + satu-pakai) = proof-of-human lebih kuat
    // dari Turnstile → LEWATI verifikasi Turnstile (hemat: user mobile sudah
    // bayar biaya OTP; risiko spam rendah karena tiap checkout butuh nomor WA
    // valid). OTP DIBYPASS darurat (CHECKOUT_OTP_REQUIRED=false) → Turnstile
    // TETAP wajib fail-closed seperti semula (prod tanpa secret = 503;
    // dev tanpa secret = lewati + warn; secret ada = token wajib lolos).
    if (mobileOtpVerified) {
      console.debug("[m-checkout] OTP lolos — verifikasi Turnstile DILEWATI (proof-of-human via Fonnte)");
    } else if (process.env.TURNSTILE_ENFORCE === "false") {
      console.warn("[m-checkout] TURNSTILE_ENFORCE=false — verifikasi anti-bot DILEWATI (mode darurat)");
    } else if (!process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY) {
      if (!isDevOrTest()) {
        return NextResponse.json(
          { error: "Verifikasi anti-bot belum dikonfigurasi. Coba lagi nanti / hubungi admin." },
          { status: 503 }
        );
      }
      console.warn("[m-checkout] CLOUDFLARE_TURNSTILE_SECRET_KEY kosong (dev) — verifikasi anti-bot dilewati");
    } else {
      const ts = await verifyTurnstileToken(turnstileToken || "", ip);
      if (!ts.success) {
        return NextResponse.json(
          { error: "Verifikasi anti-bot gagal. Muat ulang dan coba lagi." },
          { status: 403 }
        );
      }
    }

    // P0-2 KLAIM (paritas web): SEBELUM reservasi kuota kupon / tulis order.
    // INSERT-first: unique index menjadi gerbang atomik. Request paralel
    // dengan key sama kalah di constraint dan berhenti 409.
    if (idemKey) {
      const claimId: string = idemKey;
      try {
        await db.insert(Verification).values({
          id: nanoid(),
          identifier: claimId,
          value: `claim:${ip}:${Date.now()}`,
          expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        });
      } catch (claimErr: any) {
        const prior = await db.query.Verification.findFirst({
          where: (t, { eq }) => eq(t.identifier, claimId),
        });
        if (prior) {
          if (prior.value.startsWith("claim:")) {
            return NextResponse.json(
              { error: "Permintaan checkout sama sedang diproses. Tunggu sebentar lalu coba lagi." },
              { status: 409 }
            );
          }
          const priorOrder = await db.query.Order.findFirst({
            where: (t, { eq }) => eq(t.id, prior.value),
          });
          return NextResponse.json(
            {
              error: "Checkout ini sudah diproses (Idempotency-Key sama) — tidak dibuat order ganda.",
              orderId: prior.value,
              orderNumber: priorOrder?.orderNumber,
              invoiceUrl: `${siteUrl()}/orders/${prior.value}`,
            },
            { status: 409 }
          );
        }
        console.error("[m-checkout] Gagal klaim idempotensi:", claimErr);
        return NextResponse.json(
          { error: "Gagal mengunci checkout. Coba lagi sebentar." },
          { status: 503 }
        );
      }
    }

    // Kupon: reservasi kuota atomik SESUDAH klaim (B3, paritas web — validasi
    // READ-ONLY + hitung total sudah SEBELUM gerbang OTP di atas).
    if (appliedCoupon) {
      try {
        const { consumeCoupon } = await import("@/lib/coupons");
        const reserved = await consumeCoupon(appliedCoupon);
        if (!reserved) {
          await releaseIdemClaim();
          return NextResponse.json({ error: "Kuota kupon habis" }, { status: 400 });
        }
      } catch (couponErr: any) {
        await releaseIdemClaim();
        return NextResponse.json({ error: couponErr?.message || "Kupon tidak valid" }, { status: 400 });
      }
    }
    // User SELALU dari sesi login (tamu dilarang — 401 di gate awal).
    // phoneNumber body harus cocok milik akun ATAU nomor baru lolos OTP
    // (aturan lifetime/OTP di atas tetap — JANGAN ubah pricing/shipping).
    const { canonicalPhone: canonM } = await import("@/lib/phone");
    const cleanPhone = canonM(phoneNumber);
    const user: any = sessionUser;
    // Hanya perbarui phoneVerified: true ketika OTP baru terverifikasi (bukan mode bypass darurat).
    if (otpVerifiedFresh) {
      try {
        await db.update(User).set({ phoneNumber: cleanPhone, phoneVerified: true }).where(eq(User.id, user.id));
      } catch {}
    }

    const [address] = await db
      .insert(Address)
      .values({
        id: nanoid(),
        userId: user.id,
        label: deliveryMethod === "PICKUP" ? "Workshop Pickup" : "Alamat Kirim",
        recipientName,
        phoneNumber: cleanPhone,
        district: deliveryMethod === "EXPEDITION_MANUAL" ? destinationCity || district || "Luar Kota" : district || "Makassar",
        fullAddress,
        notes: [courierNotes, expeditionLabel].filter(Boolean).join(" | ") || undefined,
      })
      .returning({ id: Address.id });

    // Pembayaran QRIS Mandiri langsung saat aktif (paritas Web Checkout: user bayar dulu sebelum/bersamaan review admin)
    const { getQrisMandiriConfig, getActiveUsedTotals } = await import("@/lib/payments/qrisMandiriCharge");
    const qrisCfg = await getQrisMandiriConfig();
    let uniqueCodeDiscountIdr = 0;
    let finalTotalIdr = totalIdr;
    if (qrisCfg.active) {
      const usedTotals = await getActiveUsedTotals();
      const { allocateSequentialUniqueCode } = await import("@/lib/payments/qrisDynamic");
      const allocated = allocateSequentialUniqueCode(totalIdr, usedTotals, 500, 1000);
      if (allocated !== null && allocated > 0 && totalIdr - allocated > 1000) {
        uniqueCodeDiscountIdr = allocated;
        finalTotalIdr = totalIdr - allocated;
      }
    }
    const mobileInitialStatus = qrisCfg.active ? "PENDING_PAYMENT" : "DESIGN_REVIEW";
    const uniqueTag = uniqueCodeDiscountIdr > 0 ? `[UNIQUE_DISC:${uniqueCodeDiscountIdr}]` : null;

    // Nomor order WITA + retry anti-tabrakan (lihat checkout web).
    const { nextOrderNumber } = await import("@/lib/orderNumber");
    let createdOrder: any = null;
    let lastErr: any = null;
    for (let attempt = 0; attempt < 5 && !createdOrder; attempt++) {
      try {
        const [row] = await withBusyRetry(() => db
          .insert(Order)
          .values({
            id: nanoid(),
            orderNumber: nextOrderNumber(),
            userId: user.id,
            status: mobileInitialStatus,
            deliveryMethod,
            subtotalIdr,
            shippingCostIdr: shippingIdr,
            discountIdr: discountIdr + uniqueCodeDiscountIdr,
            totalIdr: finalTotalIdr,
            shippingAddressId: address?.id,
            reviewedBy: qrisCfg.active ? "SYSTEM_CATALOG" : undefined,
            reviewedAt: qrisCfg.active ? new Date() : undefined,
            // Marker kupon & diskon kode unik untuk restore/idempoten (pemisah `|` agar getOrderCouponCode match)
            notes: [appliedCoupon ? `COUPON:${appliedCoupon}` : null, uniqueTag].filter(Boolean).join(" | ") || null,
            courierNotes: [
              (courierNotes || "").replace(/\[(TIER|STOCK_OK|REVIEW|CATSTOCK):[^\]]*\]/gi, "").replace(/\[STOCK_OK[^\]]*\]/gi, "").trim(),
              expeditionLabel,
              turnaroundTier === "EXPRESS_24H" ? "EXPRESS 24H [TIER:EXPRESS_24H]" : "",
            ]
              .filter(Boolean)
              .join(" | ") || undefined,
          })
          .returning());
        createdOrder = row!;
      } catch (e: any) {
        lastErr = e;
        if (!String(e?.message || "").includes("UNIQUE")) throw e;
      }
    }
    if (!createdOrder) throw lastErr || new Error("Gagal buat nomor order");
    const orderRow = createdOrder;
    // P0-2 SEAL (paritas web): klaim → orderId konkret (replay = 409 + orderId).
    if (idemKey) {
      const sealId: string = idemKey;
      await db
        .update(Verification)
        .set({ value: orderRow.id, expiresAt: new Date(Date.now() + 24 * 3600 * 1000) })
        .where(eq(Verification.identifier, sealId))
        .catch(() => {});
      idemSealed = true;
    }
    // Kompensasi order yatim (lihat checkout web untuk alasan).
    // P0.5 B6 (paritas web): OrderItem + event riwayat awal ditulis SATU
    // `db.batch()` (transaksi libsql); ID item dibuat di muka agar arsip
    // desain best-effort setelah batch bisa menautkan designId.
    const itemRows = validatedItems.map((item) => ({
      id: nanoid(),
      orderId: orderRow.id,
      quantity: item.quantity,
      unitPriceIdr: item.unitPriceIdr,
      lineTotalIdr: item.lineTotalIdr,
      snapshotName: item.title || `${item.apparelSlug.toUpperCase()} Custom DTF Sablon`,
      snapshotSize: item.size,
      snapshotColorName: item.colorName,
    }));
    if (itemRows.length === 0) throw new Error("Checkout tanpa item");
    try {
      await withBusyRetry(() => db.batch([
        db.insert(OrderItem).values(itemRows),
        db.insert(OrderStatusEvent).values({
          id: nanoid(),
          orderId: orderRow.id,
          status: mobileInitialStatus,
          note: qrisCfg.active
            ? "Pesanan dari aplikasi mobile — siap pembayaran via QRIS Dinamis Mandiri."
            : "Pesanan dari aplikasi mobile — menunggu review desain admin (tanpa charge).",
        }),
      ]));
    } catch (itemsErr: any) {
      console.error("Mobile checkout items gagal, kompensasi hapus order:", orderRow.id, itemsErr?.message);
      try {
        await db.delete(OrderStatusEvent).where(eq(OrderStatusEvent.orderId, orderRow.id));
        await db.delete(OrderItem).where(eq(OrderItem.orderId, orderRow.id));
        if (address?.id) {
          await db.delete(Address).where(eq(Address.id, address.id)).catch(() => {});
        }
        await db.delete(Order).where(eq(Order.id, orderRow.id));
        // B2: order sudah dihapus → seal idempotency WAJIB dilepas juga
        // (paritas web). Tanpa ini klaim `idem:checkout:<key>` tetap menunjuk
        // orderId yatim (idemSealed=true menahan releaseIdemClaim di catch) →
        // retry key sama 409 selamanya ke order yang tak ada.
        if (idemKey) {
          const sealId: string = idemKey;
          await db.delete(Verification).where(eq(Verification.identifier, sealId)).catch(() => {});
          idemSealed = false;
        }
      } catch (compErr: any) {
        console.error("Kompensasi order yatim gagal:", orderRow.id, compErr?.message);
      }
      // Kupon yatim (mobile): kembalikan kuota best-effort, jangan gagalkan kompensasi.
      try {
        if (appliedCoupon) {
          const { restoreCoupon } = await import("@/lib/coupons");
          await restoreCoupon(appliedCoupon).catch(() => false);
        }
      } catch (e: any) {
        console.warn("Restore kupon kompensasi mobile gagal:", orderRow.id, e?.message);
      }
      throw itemsErr;
    }
    // Arsip desain kustom (sama seperti checkout web — produksi butuh decals).
    // Best-effort: order sudah sah secara transaksional.
    await Promise.all(
      validatedItems.map(async (item, idx) => {
        if (!Array.isArray(item.decals) || item.decals.length === 0) return;
        try {
          const cat = await db.query.ApparelCategory.findFirst({
            where: (t, { eq }) => eq(t.slug, item.apparelSlug),
            columns: { id: true },
          });
          if (!cat) return;
          // Hosting-kan decal base64 ke R2 dulu (jangan TEXT mentah ke DB).
          const decalsForArchive = await archiveDecalsToR2(item.decals, orderRow.orderNumber);
          const [design] = await db
            .insert(Design)
            .values({
              id: nanoid(),
              userId: user.id,
              categoryId: cat.id,
              title: item.title || `Custom ${item.apparelSlug.toUpperCase()} ${orderRow.orderNumber}`,
              colorHex: item.colorHex,
              colorName: item.colorName,
              size: item.size,
              decals: JSON.stringify(decalsForArchive),
              calculatedPriceIdr: item.lineTotalIdr,
              priceBreakdown: JSON.stringify(item.pricingSnapshot || {}),
              // K2: arsip master mobile bila dikirim (map side/decal:<id>→https).
              masterAssetUrl:
                item.masterAssetUrl && typeof item.masterAssetUrl === "object"
                  ? JSON.stringify(item.masterAssetUrl)
                  : null,
              status: "ORDERED",
            })
            .returning({ id: Design.id });
          if (design && itemRows[idx]) {
            await db.update(OrderItem).set({ designId: (design as any).id }).where(eq(OrderItem.id, itemRows[idx].id));
          }
        } catch (e: any) {
          console.warn("Arsip desain mobile gagal:", orderRow.id, e?.message);
        }
      })
    );
    const order = {
      ...orderRow,
      items: validatedItems,
    };

    let mobileQrisString: string | undefined;
    let mobileQrisReference: string | undefined;
    let mobileQrisExpiredAt: string | undefined;

    if (qrisCfg.active) {
      try {
        const { generateDynamicQris } = await import("@/lib/payments/qrisDynamic");
        mobileQrisString = generateDynamicQris(qrisCfg.staticPayload, finalTotalIdr);
        mobileQrisReference = `QRIS-MANDIRI-${order.orderNumber}`;
        mobileQrisExpiredAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
        await withBusyRetry(() => db.insert(Payment).values({
          id: nanoid(),
          orderId: order.id,
          provider: "QRIS_MANDIRI",
          providerRef: mobileQrisReference!,
          method: "QRIS_MANDIRI",
          amountIdr: finalTotalIdr,
          status: "PENDING",
        }));
      } catch (qrisErr: any) {
        console.warn("[m-checkout] QRIS Mandiri charge failed:", qrisErr?.message);
        const pendingRef = `pending-${order.id}`;
        await withBusyRetry(() => db.insert(Payment).values({
          id: nanoid(),
          orderId: order.id,
          provider: "QRIS_MANDIRI",
          providerRef: pendingRef,
          method: "QRIS",
          amountIdr: finalTotalIdr,
          status: "PENDING",
        }));
      }
    } else {
      const pendingRef = `pending-${order.id}`;
      await withBusyRetry(() => db.insert(Payment).values({
        id: nanoid(),
        orderId: order.id,
        provider: "IPAYMU",
        providerRef: pendingRef,
        method: "QRIS",
        amountIdr: finalTotalIdr,
        status: "PENDING",
      }));
    }

    // KEBIJAKAN FONNTE (owner 20 Sep 2026): Fonnte HANYA untuk OTP sekali seumur
    // hidup. Notifikasi "order confirmed" via WA DIMATIKAN (paritas web checkout;
    // hemat kuota). Invoice web + tracker tetap jadi kanal status.
    const invoiceUrl = `${siteUrl()}/orders/${order.id}`;

    return NextResponse.json({
      success: true,
      orderId: order.id,
      orderNumber: order.orderNumber,
      userId: user.id,
      status: mobileInitialStatus,
      invoiceUrl,
      amount: finalTotalIdr,
      uniqueCodeDiscountIdr,
      qrString: mobileQrisString,
      reference: mobileQrisReference,
      expiredAt: mobileQrisExpiredAt,
      paymentProvider: qrisCfg.active ? "QRIS_MANDIRI" : "IPAYMU",
      discountIdr,
      appliedCoupon,
      message: qrisCfg.active
        ? "Pesanan dibuat! Silakan scan QRIS Dinamis untuk menyelesaikan pembayaran."
        : "Pesanan masuk antrean review desain (tanpa charge). Link bayar tersedia setelah admin ACC.",
    });
  } catch (e: any) {
    console.error("Mobile checkout error:", e);
    // Klaim idempotency yang belum di-seal dilepas best-effort (paritas web).
    await releaseIdemClaim();
    const status = e?.status === 400 ? 400 : 500;
    return NextResponse.json({ error: e?.message || "Internal error" }, { status });
  }
}
