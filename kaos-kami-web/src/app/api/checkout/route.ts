import { NextRequest, NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { and, asc, eq, gte, inArray, notLike, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { siteUrl } from "@/lib/siteUrl";
import { Address, ApparelCategory, CatalogProduct, Design, Order, OrderItem, OrderStatusEvent, Payment, ProductVariant, ShopConfig, User, Verification } from "@/lib/drizzle-schema";
import { calculate6VariablePrice, materialFinishToPricing } from "@/lib/pricingEngine";
import { APPAREL_CATALOG, PRODUCT_COLORS, type ApparelType } from "@/lib/constants";
// Alur pembayaran: charge via POST /api/orders/[id]/request-payment.
// Provider pembayaran diimpor di route tersebut (lihat request-payment/route.ts).
import { hashOtp } from "@/lib/otp";
// Kebijakan Fonnte owner 20 Sep 2026: HANYA OTP — route ini tak kirim WA lain.
import { MAKASSAR_DELIVERY_OPTIONS, MAKASSAR_SUBDISTRICTS, PRODUCTION_TURNAROUND_OPTIONS } from "@/lib/shipping/deliveryOptions";
import { z } from "zod";
import { DecalLayerSchema, ApparelSlugSchema, CheckoutMasterMapSchema } from "@/lib/schemas/design";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { uploadBase64ToR2 } from "@/lib/r2";
import { maskEmail, maskPhone } from "@/lib/mask";
import { isDevOrTest } from "@/lib/envMode";
import { withBusyRetry } from "@/lib/dbRetry";
import { formatCatalogStockMarker, getCatalogInFlightQty, getCatalogSizeStock, hasWonCatalogInFlightRace, parseCatalogSizes } from "@/lib/catalogStock";

/**
 * Arsip checkout: hosting-kan decal base64 ke R2 server-side (paritas
 * POST /api/designs) agar kolom Design.decals tak menyimpan TEXT 500k×10
 * mentah. Best-effort: gagal → simpan apa adanya, checkout tetap sukses.
 */
async function archiveDecalsToR2(decals: any[], tag: string): Promise<any[]> {
  try {
    // Batasi max 6 upload base64 per checkout agar tetap aman di bawah kuota 50 subrequest Workers Free.
    let uploadedCount = 0;
    return await Promise.all(
      (decals || []).map(async (d: any, idx: number) => {
        if (typeof d?.url === "string" && d.url.startsWith("data:image")) {
          if (uploadedCount >= 6) return d;
          uploadedCount += 1;
          try {
            const up = await uploadBase64ToR2(
              d.url,
              `decals/checkout-${tag}-${idx}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.png`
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

const CheckoutItemSchema = z.object({
  apparelSlug: ApparelSlugSchema,
  productVariantId: z.string().min(1).max(64).optional(),
  designId: z.string().min(1).max(64).optional(),
  fabricThicknessSlug: z.enum(["combed-30s", "combed-24s", "combed-20s", "combed-16s", "french-terry-380"]).optional(),
  // K-F: finish visual studio → server turunkan kain fail-closed
  // (client tak dipercaya meniadakan surcharge).
  // Kompat: legacy `isAcidWash` (nonaktif Sep 2026) SENGAJA tak dideklarasi —
  // Zod strip unknown key → request lama tetap lolos, tanpa surcharge.
  materialFinishSlug: z.string().max(40).optional(),
  colorHex: z.string().regex(/^#([0-9A-Fa-f]{3,6})$/, "HEX invalid"),
  colorName: z.string().min(1).max(40),
  size: z.string().min(1).max(10),
  quantity: z.number().int().positive().max(500),
  decals: z.array(DecalLayerSchema).max(10).default([]),
  title: z.string().max(80).optional(),
  // K2: master produksi 300 DPI (map side→https + decal:<id>→https).
  // Opsional; hanya URL https yang diterima (base64 ditolak Zod) — client
  // WAJIB upload ke R2 dulu (login: /api/upload/r2 kind=master; guest:
  // POST /api/designs draft). Disimpan ke arsip Design saat checkout.
  masterAssetUrl: CheckoutMasterMapSchema.optional(),
});

const MAX_CHECKOUT_RAW_BYTES = 2 * 1024 * 1024;

const CheckoutPayloadSchema = z.object({
  recipientName: z.string().min(2, "Nama penerima wajib diisi").max(100),
  phoneNumber: z
    .string()
    .min(10, "Nomor WhatsApp wajib diisi")
    .max(16)
    .regex(/^(\+62|62|0)8[1-9][0-9]{6,10}$/, "Nomor WhatsApp tidak valid"),
  email: z.string().email().optional().or(z.literal("")),
  deliveryMethod: z.enum(["PICKUP", "FREE_MAKASSAR", "EXPEDITION_MANUAL"]),
  turnaroundTier: z.enum(["REGULER", "EXPRESS_24H"]).default("REGULER"),
  district: z.string().max(80).optional(),
  // Ekspedisi luar kota: kota tujuan + zona terpilih (harga FINAL di-resolve
  // server via zones.resolveExpeditionCost — client tak dipercaya).
  destinationCity: z.string().max(80).optional(),
  expeditionZoneId: z.string().max(64).optional(),
  // Kode pos tujuan + kurir/layanan terpilih dari quote (master 514 kota/zona).
  // Harga FINAL tetap di-resolve server (client tak dipercaya).
  destinationPostalCode: z.string().regex(/^\d{5}$/).optional(),
  expeditionCourier: z.string().max(32).optional(),
  expeditionService: z.string().max(64).optional(),
  fullAddress: z.string().min(5, "Alamat lengkap wajib diisi").max(500),
  courierNotes: z.string().max(500).optional(),
  items: z.array(CheckoutItemSchema).min(1, "Minimal 1 item di keranjang").max(20, "Maksimal 20 item per checkout"),
  turnstileToken: z.string().max(2048).optional(),
  paymentMode: z.enum(["qris", "redirect"]).optional(),
  // P0-3: bukti kepemilikan nomor WA (kode 6 digit dari /api/auth/send-otp).
  // Alias code/otp/otpToken/proof dibaca dari body mentah (lihat gerbang OTP).
  otpCode: z.string().max(32).optional(),
  couponCode: z.string().max(32).optional(),
  // Fitur Khusus Pengujian Admin (Bypass Pembayaran)
  adminBypassPayment: z.boolean().optional(),
  adminDirectConfirm: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  let idemKey: string | null = null;
  let idemSealed = false; // true setelah klaim di-upgrade ke orderId
  const releaseIdemClaim = async () => {
    if (idemKey && !idemSealed) {
      const idemId: string = idemKey;
      await db.delete(Verification).where(eq(Verification.identifier, idemId)).catch(() => {});
    }
  };
  try {
    const ip = getClientIp(req);
    const limit = await checkRateLimitAsync(`checkout:ip:${ip}`, 5, 60); // Maks 5 checkout per menit per IP
    if (limit.isLimited) {
      return NextResponse.json(
        { error: `Terlalu banyak permintaan transaksi. Silakan tunggu ${limit.resetSeconds} detik.` },
        { status: 429, headers: rateLimitHeaders(limit, 5) }
      );
    }

    // Deteksi sesi login jika ada (pembeli terdaftar)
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

    // Role dari DB adalah satu-satunya sumber otorisasi. Email hardcoded lama
    // adalah backdoor: akun CUSTOMER dengan email tersebut bisa membuat order
    // "lunas" tanpa pembayaran.
    const isAdminUser =
      sessionUser?.role === "ADMIN" || sessionUser?.role === "SUPER_ADMIN";

    // P0-2 IDEMPOTENCY: dedupe via header Idempotency-Key di tabel
    // Verification (identifier `idem:checkout:<key>` → value orderId, expiry
    // 24 jam). Verification.identifier SUDAH unique (schema + index produksi
    // `Verification_identifier_key`), jadi klaim di bawah memakai INSERT-first:
    // dua request paralel tidak bisa sama-sama menang.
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
    // Cap body mentah dulu (anti OOM: decals 500k×10 bisa 5MB sebelum Zod).
    if (rawBody.length > MAX_CHECKOUT_RAW_BYTES) {
      return NextResponse.json({ error: "Payload terlalu besar (maks 2MB)" }, { status: 413 });
    }
    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: "JSON tidak valid" }, { status: 400 });
    }
    const validation = CheckoutPayloadSchema.safeParse(body);

    if (!validation.success) {
      console.warn("[checkout] Payload validation error:", JSON.stringify(validation.error.errors, null, 2));
      return NextResponse.json({ error: validation.error.errors[0]?.message }, { status: 400 });
    }

    const {
      recipientName,
      phoneNumber,
      email,
      deliveryMethod,
      turnaroundTier,
      district,
      destinationCity,
      expeditionZoneId,
      destinationPostalCode,
      expeditionCourier,
      expeditionService,
      fullAddress,
      courierNotes,
      items,
      turnstileToken,
      paymentMode,
      couponCode,
      adminBypassPayment,
      adminDirectConfirm,
    } = validation.data;

    const allowBypassInEnv =
      (process.env.NODE_ENV !== "production" && process.env.IPAYMU_ENV !== "production") ||
      process.env.ALLOW_ADMIN_BYPASS_PAYMENT === "true";

    // Strict Server-Side Gate: Bypass pembayaran hanya untuk ADMIN & non-prod
    if (adminBypassPayment && (!isAdminUser || !allowBypassInEnv)) {
      return NextResponse.json(
        {
          error: !isAdminUser
            ? "Akses ditolak: Fitur bypass pembayaran hanya diizinkan untuk akun Admin"
            : "Fitur bypass pembayaran dinonaktifkan di lingkungan produksi.",
        },
        { status: 403 }
      );
    }
    const isAdminBypassActive = Boolean(adminBypassPayment && isAdminUser && allowBypassInEnv);

    // Enforcement Kontrol Fitur Website (ShopConfig Turso)
    const featureRows = await db
      .select()
      .from(ShopConfig)
      .where(inArray(ShopConfig.key, ["maintenance_mode", "express_sla_enabled"]))
      .catch(() => []);
    const featureMap = new Map(featureRows.map((c) => [c.key, c.value]));
    if (featureMap.get("maintenance_mode") === "true" && !isAdminUser) {
      return NextResponse.json(
        { error: "Toko sedang dalam mode maintenance sementara. Silakan coba beberapa saat lagi." },
        { status: 503 }
      );
    }
    if (featureMap.get("express_sla_enabled") === "false" && turnaroundTier === "EXPRESS_24H") {
      return NextResponse.json(
        { error: "Layanan Sablon Express 24 Jam sedang dinonaktifkan sementara oleh admin." },
        { status: 400 }
      );
    }

    // P0-3 GUARD FREE_MAKASSAR: kecamatan wajib & harus dalam whitelist kota
    // (paritas dropdown CheckoutModal←MAKASSAR_SUBDISTRICTS) — tolak 400,
    // JANGAN diam-diam memperlakukan sebagai PICKUP/Makassar generik.
    if (deliveryMethod === "FREE_MAKASSAR") {
      const pickedDistrict = (district || "").trim();
      const pickedCity = (destinationCity || "").trim();
      if (pickedCity && !/makassar|ujung\s*pandang/i.test(pickedCity)) {
        return NextResponse.json(
          {
            error: `Kota "${pickedCity}" berada di luar layanan antar gratis Makassar. Gunakan metode Ekspedisi Nasional.`,
          },
          { status: 400 }
        );
      }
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

    // Kill-switch darurat TURNSTILE_ENFORCE="false" → lewati verifikasi
    // (dipakai saat Turnstile issue/outage). RISIKO: bot/spam order bisa
    // lolos — aktifkan hanya sementara saat darurat.
    // P0-4 Turnstile FAIL-CLOSED: production tanpa secret = 503 (JANGAN
    // fail-open buta); dev tanpa secret = lewati + warn (DX lokal).
    // Secret ada = token wajib lolos verifikasi (403 bila gagal).
    if (isAdminBypassActive) {
      console.log(`[checkout] Mode pengujian Admin (${maskEmail(sessionUser?.email)}) — verifikasi anti-bot dilewati`);
    } else if (process.env.TURNSTILE_ENFORCE === "false") {
      console.warn("[checkout] TURNSTILE_ENFORCE=false — verifikasi anti-bot DILEWATI (mode darurat)");
    } else if (!process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY) {
      if (!isDevOrTest()) {
        return NextResponse.json(
          { error: "Verifikasi anti-bot belum dikonfigurasi. Coba lagi nanti / hubungi admin." },
          { status: 503 }
        );
      }
      console.warn("[checkout] CLOUDFLARE_TURNSTILE_SECRET_KEY kosong (dev) — verifikasi anti-bot dilewati");
    } else {
      const ts = await verifyTurnstileToken(turnstileToken || "", ip);
      if (!ts.success) {
        return NextResponse.json(
          { error: "Verifikasi anti-bot gagal. Muat ulang dan coba lagi." },
          { status: 403 }
        );
      }
    }

    // Fase 13: tolak apparel yang belum bisa dipesan (cap/pants/shorts)
    // dengan 400 JUJUR — SEBELUM hitung harga / tulis order / sentuh kupon & stok.
    for (const item of items) {
      const opt = APPAREL_CATALOG[item.apparelSlug as ApparelType];
      if (!opt?.orderable) {
        const reason = !opt
          ? `Apparel "${item.apparelSlug}" tidak dikenal.`
          : !opt.mockupEnabled
            ? `${opt.name} belum tersedia — mockup 3D maupun pemesanan SEGERA hadir.`
            : `${opt.name} belum bisa dipesan — mockup 3D-nya bisa dicoba di studio, tapi pemesanan SEGERA dibuka.`;
        return NextResponse.json(
          { error: `${reason} Keluarkan item ini lalu checkout ulang.` },
          { status: 400 }
        );
      }
    }

    // 1. Re-calculate entire price server-side (Never trust client prices)
    let computedSubtotalIdr = 0;
    const validatedItems: any[] = [];
    // Akumulasi qty per SKU agar dua baris identik dalam 1 keranjang tidak lolos limit stok.
    const variantChecks = new Map<string, { name: string; stockQty: number; requestedQty: number }>();
    const catalogChecks = new Map<string, { cpId: string; name: string; size: string; availableStock: number; requestedQty: number }>();

    for (const item of items) {
      // Item katalog: harga dari varian DB atau CatalogProduct (pakaian jadi)
      if (item.productVariantId) {
        if (Array.isArray(item.decals) && item.decals.length > 0) {
          return NextResponse.json(
            { error: "Item katalog siap kirim tidak dapat digabung dengan desain sablon kustom." },
            { status: 400 }
          );
        }
        const variant = await db.query.ProductVariant.findFirst({
          where: (t, { eq }) => eq(t.id, item.productVariantId!),
          with: { category: { columns: { slug: true } } },
        });

        if (variant && variant.isActive) {
          const cumulativeVariantQty = (variantChecks.get(variant.id)?.requestedQty || 0) + item.quantity;
          if (variant.stockQty < cumulativeVariantQty) {
            return NextResponse.json({ error: `Stok ${variant.name} kurang` }, { status: 400 });
          }
          // Cegah oversell bersamaan di SEMUA level stok: hitung unit yang sedang menunggu bayar/review dalam 60 menit terakhir.
          if (typeof db.select === "function") {
            const cutoff = new Date(Date.now() - 60 * 60 * 1000);
            const pendingRows = await db
              .select({
                qty: sql<number>`COALESCE(SUM(${OrderItem.quantity}), 0)`,
              })
              .from(OrderItem)
              .innerJoin(Order, eq(OrderItem.orderId, Order.id))
              .where(
                and(
                  eq(OrderItem.productVariantId, variant.id),
                  inArray(Order.status, ["PENDING_PAYMENT", "DESIGN_REVIEW"]),
                  gte(Order.createdAt, cutoff)
                )
              );
            const inFlightQty = Number(pendingRows[0]?.qty || 0);
            if (variant.stockQty - inFlightQty < cumulativeVariantQty) {
              return NextResponse.json(
                {
                  error: `Stok ${variant.name} sedang dipesan pembeli lain (${Math.max(0, variant.stockQty - inFlightQty)} tersisa). Coba beberapa menit lagi.`,
                },
                { status: 409 }
              );
            }
          }
          variantChecks.set(variant.id, {
            name: variant.name,
            stockQty: variant.stockQty,
            requestedQty: cumulativeVariantQty,
          });
          const lineTotal = variant.priceIdr * item.quantity;
          if (!Number.isSafeInteger(lineTotal) || lineTotal < 0) {
            return NextResponse.json({ error: "Hitungan harga tidak valid" }, { status: 400 });
          }
          computedSubtotalIdr += lineTotal;
          validatedItems.push({
            ...item,
            apparelSlug: (variant.category?.slug || item.apparelSlug) as any,
            unitPriceIdr: variant.priceIdr,
            lineTotalIdr: lineTotal,
            pricingSnapshot: { source: "variant", variantId: variant.id },
          });
          continue;
        }

        // Cek tabel CatalogProduct (koleksi pakaian jadi siap kirim)
        const lastUnderscore = item.productVariantId.lastIndexOf("_");
        const cpId = lastUnderscore !== -1 ? item.productVariantId.substring(0, lastUnderscore) : item.productVariantId;
        const catalogProduct = await db.query.CatalogProduct.findFirst({
          where: (t, { eq, or }) => or(eq(t.id, item.productVariantId!), eq(t.id, cpId)),
        });

        if (catalogProduct && catalogProduct.isActive) {
          const allowedSizes = parseCatalogSizes(catalogProduct.sizes);
          const normSize = String(item.size || "").trim().toUpperCase();
          if (!normSize || (allowedSizes.length > 0 && !allowedSizes.includes(normSize))) {
            return NextResponse.json(
              { error: `Ukuran ${item.size || "(kosong)"} tidak tersedia untuk ${catalogProduct.name}.` },
              { status: 400 }
            );
          }
          const catKey = `${catalogProduct.id}:${normSize}`;
          const cumulativeCatQty = (catalogChecks.get(catKey)?.requestedQty || 0) + item.quantity;
          const [availableStock, inFlightCat] = await Promise.all([
            getCatalogSizeStock(catalogProduct.id, normSize),
            getCatalogInFlightQty(catalogProduct.id, normSize),
          ]);
          if (availableStock < cumulativeCatQty) {
            return NextResponse.json(
              { error: `Stok ${catalogProduct.name} ukuran ${normSize} habis/kurang (${availableStock} tersisa).` },
              { status: 400 }
            );
          }
          if (availableStock - inFlightCat < cumulativeCatQty) {
            return NextResponse.json(
              {
                error: `Stok ${catalogProduct.name} (${normSize}) sedang dipesan pembeli lain (${Math.max(0, availableStock - inFlightCat)} tersisa). Coba sebentar lagi.`,
              },
              { status: 409 }
            );
          }
          catalogChecks.set(catKey, {
            cpId: catalogProduct.id,
            name: catalogProduct.name,
            size: normSize,
            availableStock,
            requestedQty: cumulativeCatQty,
          });
          let parsedTags: any = null;
          try {
            if (catalogProduct.tags) {
              parsedTags =
                typeof catalogProduct.tags === "string"
                  ? JSON.parse(catalogProduct.tags)
                  : catalogProduct.tags;
            }
          } catch {}
          const rawSizePrice = Number(parsedTags?.sizePrices?.[normSize]);
          const unitPriceIdr =
            Number.isSafeInteger(rawSizePrice) && rawSizePrice >= 1000
              ? rawSizePrice
              : catalogProduct.basePriceIdr;

          const lineTotal = unitPriceIdr * item.quantity;
          if (!Number.isSafeInteger(lineTotal) || lineTotal < 0) {
            return NextResponse.json({ error: "Hitungan harga tidak valid" }, { status: 400 });
          }
          computedSubtotalIdr += lineTotal;
          validatedItems.push({
            ...item,
            apparelSlug: (catalogProduct.apparelSlug || item.apparelSlug) as any,
            unitPriceIdr,
            lineTotalIdr: lineTotal,
            pricingSnapshot: {
              source: "catalog",
              catalogProductId: catalogProduct.id,
              size: normSize,
            },
          });
          continue;
        }

        return NextResponse.json({ error: "Varian produk tidak tersedia" }, { status: 400 });
      }

      // Desain kustom tersimpan dari lemari (wardrobe) / reorder: selalu cek kepemilikan
      // jika designId dikirim (meski item.decals diisi oleh client).
      if (item.designId) {
        const savedDesign = await db.query.Design.findFirst({
          where: (t, { eq: eqD }) => eqD(t.id, item.designId!),
          with: { category: { columns: { slug: true } } },
        });
        if (!savedDesign) {
          return NextResponse.json({ error: "Desain tersimpan tidak ditemukan" }, { status: 404 });
        }
        const isStaffSession =
          Boolean(sessionUser?.role) &&
          ["ADMIN", "SUPER_ADMIN", "PRODUCTION_STAFF"].includes(sessionUser.role);
        if (savedDesign.userId && (!sessionUser || (savedDesign.userId !== sessionUser.id && !isStaffSession))) {
          return NextResponse.json({ error: "Akses ditolak ke desain milik pengguna lain" }, { status: 403 });
        }
        if (!Array.isArray(item.decals) || item.decals.length === 0) {
          try {
            const parsedDecals = JSON.parse(savedDesign.decals || "[]");
            item.decals = Array.isArray(parsedDecals) ? parsedDecals : [];
          } catch {
            item.decals = [];
          }
          if (savedDesign.category?.slug) {
            item.apparelSlug = savedDesign.category.slug as any;
          }
          if (savedDesign.colorHex) item.colorHex = savedDesign.colorHex;
          if (savedDesign.colorName) item.colorName = savedDesign.colorName;
          if (savedDesign.size && !item.size) item.size = savedDesign.size;
          if (savedDesign.masterAssetUrl && !item.masterAssetUrl) {
            try {
              item.masterAssetUrl = JSON.parse(savedDesign.masterAssetUrl);
            } catch {
              item.masterAssetUrl = savedDesign.masterAssetUrl as any;
            }
          }
        }
      }

      // Validasi orderable & hitung pigmen/finish SETELAH savedDesign override agar tak bisa dibypass via designId.
      const resolvedOpt = APPAREL_CATALOG[item.apparelSlug as ApparelType];
      if (!resolvedOpt?.orderable) {
        return NextResponse.json(
          { error: `${resolvedOpt?.name || item.apparelSlug} belum bisa dipesan — keluarkan item ini lalu checkout ulang.` },
          { status: 400 }
        );
      }
      const matchedColor = PRODUCT_COLORS.find(
        (c) => c.hex.toLowerCase() === item.colorHex.toLowerCase()
      );
      const isSpecialPigment = !!matchedColor?.isSpecialPigment;
      const finishPricing = materialFinishToPricing(item.materialFinishSlug);

      const pricing = calculate6VariablePrice({
        apparelSlug: item.apparelSlug,
        fabricThicknessSlug: item.fabricThicknessSlug ?? finishPricing.fabricThicknessSlug,
        size: item.size,
        colorHex: item.colorHex,
        isSpecialPigment,
        decals: item.decals || [],
        quantity: item.quantity,
      });

      // Sinkronisasi stok bahan kaos polos Studio 3D (ProductVariant) untuk item custom:
      // cari varian aktif dengan ukuran + warna cocok (prioritaskan stok terbanyak) agar
      // stok dicek saat checkout dan otomatis terpotong saat lunas di confirmOrderPaid.
      let resolvedBlankVariantId: string | null = null;
      if (typeof db.query?.ApparelCategory?.findFirst === "function" && typeof db.query?.ProductVariant?.findMany === "function") {
        try {
          const normSlug = String(item.apparelSlug || "").toLowerCase().trim();
          const slugCandidates = Array.from(
            new Set([
              normSlug,
              ...(normSlug === "tshirt" ? ["tee"] : normSlug === "tee" ? ["tshirt"] : []),
              ...(normSlug === "crewneck" ? ["sweater"] : normSlug === "sweater" ? ["crewneck"] : []),
              ...(normSlug === "shirt" ? ["jacket"] : normSlug === "jacket" ? ["shirt"] : []),
            ])
          );
          const cats = await db
            .select({ id: ApparelCategory.id })
            .from(ApparelCategory)
            .where(inArray(ApparelCategory.slug, slugCandidates));
          const catIds = cats.map((c) => c.id);
          if (catIds.length > 0) {
            const normHex = String(item.colorHex || "").toLowerCase().trim();
            const normSize = String(item.size || "").toUpperCase().trim();
            const isWhite = ["#ffffff", "#f0efeb", "#efece6", "#f1f5f9", "#f7f5f0"].includes(normHex);
            const isBlack = ["#121214", "#111111", "#000000"].includes(normHex);
            const hexAliases = isWhite
              ? ["#ffffff", "#f0efeb", "#efece6", "#f1f5f9", "#f7f5f0"]
              : isBlack
                ? ["#121214", "#111111", "#000000"]
                : [normHex];

            const candidateVariants = await db.query.ProductVariant.findMany({
              where: (t, { and: andFn, eq: eqFn, inArray: inArrFn }) =>
                andFn(
                  inArrFn(t.categoryId, catIds),
                  eqFn(t.isActive, true),
                  eqFn(t.size, normSize),
                  notLike(t.sku, "TS-TNG-LIMITED%")
                ),
            });

            const colorMatches = candidateVariants.filter((v) =>
              hexAliases.includes(String(v.colorHex || "").toLowerCase().trim())
            );
            if (colorMatches.length > 0) {
              colorMatches.sort((a, b) => (b.stockQty ?? 0) - (a.stockQty ?? 0));
              const best = colorMatches[0]!;
              const cumulativeVariantQty = (variantChecks.get(best.id)?.requestedQty || 0) + item.quantity;
              if (!isAdminBypassActive && best.stockQty < cumulativeVariantQty) {
                return NextResponse.json(
                  { error: `Stok bahan ${best.name} ukuran ${normSize} habis/kurang (${Math.max(0, best.stockQty)} tersisa).` },
                  { status: 400 }
                );
              }
              if (!isAdminBypassActive && typeof db.select === "function") {
                const cutoff = new Date(Date.now() - 60 * 60 * 1000);
                const pendingRows = await db
                  .select({
                    qty: sql<number>`COALESCE(SUM(${OrderItem.quantity}), 0)`,
                  })
                  .from(OrderItem)
                  .innerJoin(Order, eq(OrderItem.orderId, Order.id))
                  .where(
                    and(
                      eq(OrderItem.productVariantId, best.id),
                      inArray(Order.status, ["PENDING_PAYMENT", "DESIGN_REVIEW"]),
                      gte(Order.createdAt, cutoff)
                    )
                  );
                const inFlightQty = Number(pendingRows[0]?.qty || 0);
                if (best.stockQty - inFlightQty < cumulativeVariantQty) {
                  return NextResponse.json(
                    {
                      error: `Stok bahan ${best.name} (${normSize}) sedang dipesan pembeli lain (${Math.max(0, best.stockQty - inFlightQty)} tersisa).`,
                    },
                    { status: 409 }
                  );
                }
              }
              variantChecks.set(best.id, {
                name: best.name,
                stockQty: best.stockQty,
                requestedQty: cumulativeVariantQty,
              });
              resolvedBlankVariantId = best.id;
            }
          }
        } catch (vErr: any) {
          console.warn("[checkout] Lookup stok bahan custom gagal (non-fatal):", vErr?.message);
        }
      }

      computedSubtotalIdr += pricing.totalPriceIdr;

      validatedItems.push({
        ...item,
        resolvedBlankVariantId,
        unitPriceIdr: pricing.unitPriceIdr,
        lineTotalIdr: pricing.totalPriceIdr,
        pricingSnapshot: pricing,
      });
    }

    // 2. Add Shipping Cost & Turnaround Surcharge
    const selectedDelivery = MAKASSAR_DELIVERY_OPTIONS.find((d) => d.method === deliveryMethod);
    let shippingCostIdr = selectedDelivery?.costIdr || 0;
    // Ekspedisi luar kota: ongkir dari tabel zona (server-side, bukan flat).
    let expeditionLabel = "";
    if (deliveryMethod === "EXPEDITION_MANUAL") {
      // Ongkir (keputusan owner #20=A, 23 Okt 2026): TANPA live API pihak ketiga.
      // Urutan: Master Database 514 kota/kabupaten → tabel zona → flat 25k.
      // Berat: ±250g per pcs (kaos + packing).
      const totalQty = validatedItems.reduce((a, it) => a + (it.quantity || 0), 0);
      const weightGrams = Math.max(250, totalQty * 250);
      let resolved = false;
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
            { error: "Kurir/layanan ekspedisi yang dipilih tidak tersedia untuk kota tujuan." },
            { status: 400 }
          );
        }
        shippingCostIdr = pick.costIdr;
        expeditionLabel = `${pick.courierName} ${pick.serviceName} ke ${masterQuote.city.city} (est. ${pick.etdText})`;
        resolved = true;
      }

      // Bila master database tidak cocok, gunakan fallback tabel zona.
      if (!resolved) {
        const { resolveExpeditionCost } = await import("@/lib/shipping/zones");
        const resolvedZone = await resolveExpeditionCost({
          zoneId: expeditionZoneId,
          city: destinationCity || district,
        });
        shippingCostIdr = resolvedZone.costIdr;
        if (resolvedZone.zone) {
          expeditionLabel = `Ekspedisi ${resolvedZone.zone.courier} ${resolvedZone.zone.service} ke ${resolvedZone.zone.city} (est. ${resolvedZone.zone.etdLabel})`;
        }
      }
    }

    const selectedTurnaround = PRODUCTION_TURNAROUND_OPTIONS.find((t) => t.tier === turnaroundTier);
    const turnaroundSurchargeIdr = selectedTurnaround?.surchargeIdr || 0;

    // B3: validasi kupon READ-ONLY + hitung total SEBELUM gerbang OTP agar OTP
    // satu-pakai tak hangus sia-sia bila kupon invalid / total di luar batas.
    // Reservasi kuota (consumeCoupon, tulis) tetap SESUDAH klaim di bawah.
    let discountIdr = 0;
    let appliedCoupon: string | null = null;
    if (couponCode?.trim()) {
      try {
        const { validateCoupon } = await import("@/lib/coupons");
        const c = await validateCoupon(couponCode, computedSubtotalIdr);
        discountIdr = c.discountIdr;
        appliedCoupon = c.code;
      } catch (couponErr: any) {
        return NextResponse.json({ error: couponErr?.message || "Kupon tidak valid" }, { status: 400 });
      }
    }
    const computedTotalIdr = computedSubtotalIdr - discountIdr + shippingCostIdr + turnaroundSurchargeIdr;
    // Batas wajar transaksi tunggal (anti total fiktif ke gateway).
    if (!Number.isSafeInteger(computedTotalIdr) || computedTotalIdr < 10000 || computedTotalIdr > 500_000_000) {
      return NextResponse.json({ error: "Total transaksi di luar batas wajar" }, { status: 400 });
    }

    // Kill-switch darurat CHECKOUT_OTP_REQUIRED="false" → lewati gerbang OTP
    // (dipakai saat Fonnte mati). RISIKO: bypass OTP = order fiktif mungkin
    // (nomor WA tak terverifikasi) — aktifkan hanya sementara saat darurat.
    // P0-3 GERBANG OTP (paritas repay): dipasang SETELAH semua 400 validasi
    // sessionUser sudah resolved di gate awal (tamu sudah 401) — pakai ulang.
    const cleanOrderPhone = phoneNumber.replace(/[^0-9]/g, "");

    // OPTIMALISASI FONNTE (Keputusan Sep 2026):
    // Verifikasi nomor telepon HANYA SEKALI SELAMANYA per akun!
    // Bila akun sudah pernah verifikasi (phoneVerified === true) dan nomor WA
    // yang digunakan sama dengan nomor akunnya -> LEWATI GERBANG OTP!
    const cleanUserPhone = (sessionUser?.phoneNumber || "").replace(/[^0-9]/g, "").replace(/^0/, "62");
    const isAlreadyVerified =
      Boolean(sessionUser?.phoneVerified) &&
      Boolean(sessionUser?.phoneNumber) &&
      cleanUserPhone === cleanOrderPhone.replace(/^0/, "62");

    // Tamu & pembeli produk katalog e-commerce (ready stock tanpa kustomisasi sablon)
    // dapat langsung checkout tanpa kewajiban OTP agar alur pembelian cepat & lancar.
    const isAllCatalogReadyStock = items.every(
      (it) => !!it.productVariantId && (!Array.isArray(it.decals) || it.decals.length === 0)
    );
    // Hanya bypass mode sandbox di dev/test (di production IPAYMU_ENV=sandbox TIDAK boleh mematikan OTP).
    const isSandboxMode = isDevOrTest() && process.env.IPAYMU_ENV === "sandbox";
    let otpVerifiedFresh = false;
    if (
      isAllCatalogReadyStock ||
      process.env.CHECKOUT_OTP_REQUIRED === "false" ||
      isAlreadyVerified ||
      isSandboxMode ||
      isAdminBypassActive
    ) {
      if (isAdminBypassActive) {
        console.log(`[checkout] Mode pengujian Admin (${maskEmail(sessionUser?.email)}) — gerbang OTP dilewati.`);
      } else if (isAlreadyVerified) {
        console.log(`[checkout] Akun ${sessionUser?.id} (${maskPhone(cleanOrderPhone)}) sudah phoneVerified — gerbang OTP dilewati.`);
      } else if (isAllCatalogReadyStock) {
        console.log(`[checkout] Pembelian produk jadi e-commerce katalog (${maskPhone(cleanOrderPhone)}) — gerbang OTP dilewati.`);
      } else {
        console.warn(`[checkout] Gerbang OTP DILEWATI (${isSandboxMode ? "mode sandbox audit" : "CHECKOUT_OTP_REQUIRED=false"})`);
      }
    } else {
      const otpRaw =
        (body as any)?.otpCode ??
        (body as any)?.code ??
        (body as any)?.otp ??
        (body as any)?.otpToken ??
        (body as any)?.proof;
      const otpParsed = z
        .object({
          phoneNumber: z.string().min(9).max(20),
          otp: z.string().regex(/^\d{6}$/),
        })
        .safeParse({
          phoneNumber: (body as any)?.phoneNumber,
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
      // I3: kunci kanonis — sama dengan send-otp agar kode ketemu lintas format.
      const { canonicalPhone } = await import("@/lib/phone");
      const cleanProofPhone = canonicalPhone(otpParsed.data.phoneNumber);
      const cleanOrderPhoneCanon = canonicalPhone(cleanOrderPhone);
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
      // Satu pesan untuk salah & kadaluarsa (anti-oracle, paritas repay/verify-otp).
      if (!otpRecord || new Date() > otpRecord.expiresAt) {
        return NextResponse.json({ error: "Kode OTP salah atau kadaluarsa" }, { status: 401 });
      }
      // Owner-match SEBELUM hanguskan — nomor lain tak boleh menghanguskan OTP sah.
      if (!cleanOrderPhoneCanon || cleanProofPhone !== cleanOrderPhoneCanon) {
        return NextResponse.json({ error: "OTP bukan milik nomor pemesan ini" }, { status: 403 });
      }
      // Satu-pakai: hanguskan seperti verify-otp / repay / track/orders.
      await db.delete(Verification).where(eq(Verification.identifier, `otp:${cleanProofPhone}`)).catch(() => {});
      otpVerifiedFresh = true;
    } // end CHECKOUT_OTP_REQUIRED / isAlreadyVerified;

    // P0-2 KLAIM: tandai key sedang diproses SEBELUM reservasi kuota kupon /
    // tulis order — retry sequential dengan key sama berhenti di cek replay
    // (409), tak bakar kupon ganda. Klaim pendek (10 mnt); di-upgrade ke
    // orderId + 24 jam setelah order terbuat (lihat seal di bawah).
    if (idemKey) {
      const claimId: string = idemKey;
      try {
        // INSERT-first: unique index Verification.identifier adalah gerbang
        // atomik. Dua request paralel dengan key sama: satu menang, satu
        // kena unique constraint dan berhenti 409 (tidak ada delete-then-insert
        // yang bisa saling menimpa).
        await withBusyRetry(() =>
          db.insert(Verification).values({
            id: nanoid(),
            identifier: claimId,
            value: `claim:${ip}:${Date.now()}`,
            expiresAt: new Date(Date.now() + 10 * 60 * 1000),
          })
        );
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
        // Bukan konflik klaim (DB error). Jangan lanjut tanpa klaim.
        console.error("[checkout] Gagal klaim idempotensi:", claimErr);
        return NextResponse.json(
          { error: "Gagal mengunci checkout. Coba lagi sebentar." },
          { status: 503 }
        );
      }
    }

    // Cek apakah item adalah kustom (memiliki decal atau designId) atau pakaian jadi katalog siap kirim
    const isCustomDesign = validatedItems.some(
      (it) => (Array.isArray(it.decals) && it.decals.length > 0) || Boolean(it.designId)
    );

    // K-ARCH: Cek auth custom-design SEBELUM consumeCoupon agar 401 tak pernah membakar kupon.
    if (isCustomDesign && !sessionUser) {
      await releaseIdemClaim();
      return NextResponse.json(
        {
          error: "Pemesanan sablon kustom 3D Studio wajib masuk / buat akun terlebih dahulu agar desain Anda tersimpan dan dapat ditinjau oleh tim workshop.",
          requiresAuth: true,
        },
        { status: 401 }
      );
    }

    // 2b. Kupon: reservasi kuota atomik SESUDAH klaim & cek auth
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

    // 3. User: gunakan sesi login jika ada, atau buatkan akun tamu non-verified terpisah
    // (cegah guest menempelkan order/alamat ke akun user terdaftar lewat email/HP orang lain).
    const cleanPhone = cleanOrderPhone;
    let user: any = sessionUser;

    if (!user) {
      const placeholderEmail = `${cleanPhone}@kaoskami.phone`;
      let userRow = otpVerifiedFresh
        ? await db.query.User.findFirst({
            where: (t, { eq, or }) => or(eq(t.phoneNumber, cleanPhone), eq(t.email, placeholderEmail)),
          })
        : await db.query.User.findFirst({
            where: (t, { and, eq }) =>
              and(eq(t.email, placeholderEmail), eq(t.phoneVerified, false)),
          });
      if (!userRow) {
        const safeGuestEmail = `${cleanPhone}.${nanoid(6).toLowerCase()}@guest.kaoskami.local`;
        const [created] = await withBusyRetry(() =>
          db
            .insert(User)
            .values({
              id: nanoid(),
              name: recipientName.trim(),
              email: otpVerifiedFresh ? placeholderEmail : safeGuestEmail,
              phoneNumber: otpVerifiedFresh ? cleanPhone : null,
              role: "CUSTOMER",
              phoneVerified: otpVerifiedFresh,
              emailVerified: false,
            })
            .returning()
        );
        userRow = created;
      }
      user = userRow;
    } else if (otpVerifiedFresh) {
      try {
        await withBusyRetry(() =>
          db
            .update(User)
            .set({ phoneNumber: cleanPhone, phoneVerified: true })
            .where(eq(User.id, user.id))
        );
      } catch {}
    }

    // 4. Save Address
    const [address] = await withBusyRetry(() =>
      db
        .insert(Address)
        .values({
          id: nanoid(),
          userId: user.id,
          label: deliveryMethod === "PICKUP" ? "Workshop Pickup" : "Alamat Kirim",
          recipientName,
          phoneNumber: cleanPhone,
          district: deliveryMethod === "EXPEDITION_MANUAL" ? destinationCity || district || "Luar Kota" : district || "Makassar",
          fullAddress,
          notes: courierNotes,
        })
        .returning({ id: Address.id })
    );

    const { getQrisMandiriConfig, getActiveUsedTotals } = await import("@/lib/payments/qrisMandiriCharge");
    const qrisCfg = await getQrisMandiriConfig();

    const isSandbox = isSandboxMode;
    // Produk katalog ready-stock: selalu bayar langsung via Direct QRIS.
    // Pesanan sablon kustom 3D Studio: saat QRIS_MANDIRI aktif, pembeli juga langsung
    // bayar di muka (Pay-First: 0% MDR memudahkan refund penuh bila desain ditolak Admin).
    const isImmediatePayment = isAdminBypassActive
      ? Boolean(adminDirectConfirm)
      : (qrisCfg.active ? true : !isCustomDesign);
    const initialStatus = isAdminBypassActive
      ? (adminDirectConfirm ? "PENDING_PAYMENT" : "DESIGN_REVIEW")
      : (isImmediatePayment ? "PENDING_PAYMENT" : "DESIGN_REVIEW");

    // 5. Generate Human-Readable Order Number (KK-YYYYMMDD-XXXX, tanggal WITA)
    // + retry anti-tabrakan UNIQUE (ruang 9000/hari bisa penuh saat ramai).
    const { nextOrderNumber } = await import("@/lib/orderNumber");

    const qrisStaticPayload = qrisCfg.staticPayload;
    const useQrisMandiri = isImmediatePayment && !isAdminBypassActive && qrisCfg.active;

    let uniqueCodeDiscountIdr = 0;
    let finalDiscountIdr = discountIdr;
    let finalTotalIdr = computedTotalIdr;

    if (useQrisMandiri) {
      const usedTotals = await getActiveUsedTotals();
      const { allocateSequentialUniqueCode } = await import("@/lib/payments/qrisDynamic");
      const allocated = allocateSequentialUniqueCode(computedTotalIdr, usedTotals, 500, 1000);
      if (allocated && allocated > 0) {
        uniqueCodeDiscountIdr = allocated;
        finalDiscountIdr += allocated;
        finalTotalIdr = computedTotalIdr - allocated;
      }
    }

    let orderBase: any = null;
    let lastErr: any = null;
    const testTag = isAdminBypassActive ? "[TEST_ORDER:ADMIN_BYPASS]" : null;
    const uniqueTag = uniqueCodeDiscountIdr > 0 ? `[UNIQUE_DISC:${uniqueCodeDiscountIdr}]` : null;
    const combinedNotes = [appliedCoupon ? `COUPON:${appliedCoupon}` : null, uniqueTag, testTag].filter(Boolean).join(" | ") || null;
    const testCourierTag = isAdminBypassActive ? "[UJI COBA ADMIN]" : "";

    const catalogStockEntries = Array.from(catalogChecks.values()).map((c) => ({
      cpId: c.cpId,
      size: c.size,
      qty: c.requestedQty,
    }));
    const catalogStockMarker = formatCatalogStockMarker(catalogStockEntries);

    for (let attempt = 0; attempt < 5 && !orderBase; attempt++) {
      try {
        const [row] = await withBusyRetry(() =>
          db
            .insert(Order)
            .values({
              id: nanoid(),
              orderNumber: nextOrderNumber(),
              userId: user.id,
              // Katalog ready-stock atau audit sandbox: langsung PENDING_PAYMENT
              status: initialStatus,
              reviewedBy: (isAdminBypassActive && adminDirectConfirm)
                ? "ADMIN_TEST_BYPASS"
                : (isImmediatePayment ? (isCustomDesign ? "AUDIT_SANDBOX" : "SYSTEM_CATALOG") : null),
              deliveryMethod,
              subtotalIdr: computedSubtotalIdr,
              shippingCostIdr,
              discountIdr: finalDiscountIdr,
              totalIdr: finalTotalIdr,
              shippingAddressId: address?.id,
              // Marker kupon untuk restore kuota saat batal/refund + marker test order
              notes: combinedNotes,
              // Marker tier/stok SERVER-ONLY: notes user dibersihkan agar tak bisa spoof.
              courierNotes: [
                (courierNotes || "")
                  .replace(/\[(TIER|STOCK_OK|REVIEW|CATSTOCK):[^\]]*\]/gi, "")
                  .replace(/\[STOCK_OK[^\]]*\]/gi, "")
                  .trim(),
                expeditionLabel,
                turnaroundTier === "EXPRESS_24H" ? "EXPRESS 24H [TIER:EXPRESS_24H]" : "",
                catalogStockMarker,
                testCourierTag,
              ]
                .filter(Boolean)
                .join(" | "),
            })
            .returning()
        );
        orderBase = row!;
      } catch (e: any) {
        lastErr = e;
        if (!String(e?.message || "").includes("UNIQUE")) throw e;
      }
    }
    if (!orderBase) throw lastErr || new Error("Gagal buat nomor order");
    const orderRow = orderBase;
    // P0-2 SEAL: klaim → orderId konkret (replay key sama = 409 + orderId,
    // client lanjut bayar via repay, BUKAN checkout ulang).
    if (idemKey) {
      const sealId: string = idemKey;
      await db
        .update(Verification)
        .set({ value: orderRow.id, expiresAt: new Date(Date.now() + 24 * 3600 * 1000) })
        .where(eq(Verification.identifier, sealId))
        .catch(() => {});
      idemSealed = true;
    }
    // Kompensasi order yatim: jika tulis items/riwayat gagal setelah order
    // terbuat (libsql/web tanpa transaksi interaktif), hapus order-nya agar
    // tidak ada order tanpa item di admin. Address fresh-id request ini ikut
    // dihapus. Kegagalan kompensasi di-log saja.
    // P0.5 B6 (audit 06-DATA-LAYER C2): OrderItem + event riwayat awal ditulis
    // SATU `db.batch()` (transaksi libsql) dibungkus withBusyRetry. ID item dibuat di muka agar arsip
    // desain best-effort SETELAH batch bisa menautkan designId.
    // Kompensasi order yatim tetap dipertahankan untuk kegagalan batch.
    const itemRows = validatedItems.map((item) => ({
      id: nanoid(),
      orderId: orderRow.id,
      productVariantId:
        item.pricingSnapshot?.source === "variant"
          ? item.productVariantId
          : item.resolvedBlankVariantId || null,
      designId: item.designId || null,
      quantity: item.quantity,
      unitPriceIdr: item.unitPriceIdr,
      lineTotalIdr: item.lineTotalIdr,
      snapshotName: item.title || `${item.apparelSlug.toUpperCase()} Custom DTF Sablon`,
      snapshotSize: item.size,
      snapshotColorName: item.colorName,
    }));
    if (itemRows.length === 0) throw new Error("Checkout tanpa item");
    try {
      await withBusyRetry(() =>
        db.batch([
          db.insert(OrderItem).values(itemRows),
          db.insert(OrderStatusEvent).values({
            id: nanoid(),
            orderId: orderRow.id,
            status: initialStatus,
            note: isImmediatePayment
              ? `Pesanan dibuat (${recipientName}) — siap pembayaran via ${useQrisMandiri ? "QRIS Dinamis Mandiri" : "QRIS Pembayaran"}.`
              : `Pesanan dibuat oleh pelanggan (${recipientName}) — menunggu review desain admin (tanpa charge).`,
          }),
        ])
      );

      // Tie-breaker anti-TOCTOU pasca-komit antrean (menghilangkan race condition antar checkout bersamaan).
      if (typeof db.select === "function") {
        const cutoff = new Date(Date.now() - 60 * 60 * 1000);
        for (const [variantId, meta] of variantChecks.entries()) {
          const activeRows = await db
            .select({ orderId: Order.id, qty: OrderItem.quantity })
            .from(OrderItem)
            .innerJoin(Order, eq(OrderItem.orderId, Order.id))
            .where(
              and(
                eq(OrderItem.productVariantId, variantId),
                inArray(Order.status, ["PENDING_PAYMENT", "DESIGN_REVIEW"]),
                gte(Order.createdAt, cutoff)
              )
            )
            .orderBy(asc(Order.createdAt), asc(Order.id));
          let cumulative = 0;
          let won = true;
          for (const row of activeRows) {
            cumulative += Number(row.qty) || 0;
            if (row.orderId === orderRow.id) {
              won = cumulative <= meta.stockQty;
              break;
            }
          }
          if (!won) {
            const conflictErr: any = new Error(
              `Stok ${meta.name} baru saja dipesan habis oleh pembeli lain. Silakan coba beberapa menit lagi.`
            );
            conflictErr.status = 409;
            throw conflictErr;
          }
        }
        for (const catMeta of catalogChecks.values()) {
          const won = await hasWonCatalogInFlightRace(
            catMeta.cpId,
            catMeta.size,
            catMeta.availableStock,
            orderRow.id
          );
          if (!won) {
            const conflictErr: any = new Error(
              `Stok ${catMeta.name} (${catMeta.size}) baru saja dipesan habis oleh pembeli lain. Silakan coba beberapa menit lagi.`
            );
            conflictErr.status = 409;
            throw conflictErr;
          }
        }
      }
    } catch (itemsErr: any) {
      console.error("Checkout items gagal, kompensasi hapus order:", orderRow.id, itemsErr?.message);
      try {
        await db.delete(OrderStatusEvent).where(eq(OrderStatusEvent.orderId, orderRow.id));
        await db.delete(OrderItem).where(eq(OrderItem.orderId, orderRow.id));
        if (address?.id) {
          await db.delete(Address).where(eq(Address.id, address.id)).catch(() => {});
        }
        await db.delete(Order).where(eq(Order.id, orderRow.id));
        // B2: order sudah dihapus → seal idempotency WAJIB dilepas juga.
        // Tanpa ini klaim `idem:checkout:<key>` tetap menunjuk orderId yatim
        // (idemSealed=true menahan releaseIdemClaim di catch) → retry key sama
        // 409 selamanya ke order yang tak ada. Hapus baris seal + buka kunci
        // agar retry membuat order baru yang sehat.
        if (idemKey) {
          const sealId: string = idemKey;
          await db.delete(Verification).where(eq(Verification.identifier, sealId)).catch(() => {});
          idemSealed = false;
        }
      } catch (compErr: any) {
        console.error("Kompensasi order yatim gagal:", orderRow.id, compErr?.message);
      }
      // Kupon yatim: kuota sudah di-reserve sebelum order dibuat. Kembalikan
      // best-effort agar tak hangus; JANGAN gagalkan kompensasi bila gagal.
      try {
        if (appliedCoupon) {
          const { restoreCoupon } = await import("@/lib/coupons");
          await restoreCoupon(appliedCoupon).catch(() => false);
        }
      } catch (e: any) {
        console.warn("Restore kupon kompensasi gagal:", orderRow.id, e?.message);
      }
      throw itemsErr;
    }
    // Arsipkan desain kustom ke tabel Design + tautkan item (audit E2E:
    // sebelumnya custom-decals TAK PERNAH sampai produksi — task selalu
    // fallback 28.5×16 front tanpa master). Best-effort: order sudah sah
    // secara transaksional, kegagalan arsip tidak membatalkannya.
    await Promise.all(
      validatedItems.map(async (item, idx) => {
        if (item.designId || item.productVariantId || item.pricingSnapshot?.source === "catalog") return;
        if (!Array.isArray(item.decals) || item.decals.length === 0) return;
        try {
          const cat = await db.query.ApparelCategory.findFirst({
            where: (t, { eq }) => eq(t.slug, item.apparelSlug),
            columns: { id: true },
          });
          if (!cat) return;
          // Hosting-kan decal base64 ke R2 dulu (jangan simpan TEXT
          // 500k×10 mentah ke DB — paritas POST /api/designs).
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
              // K2: arsip master produksi dari checkout (map side→https +
              // decal:<id>→https). Null bila client tak kirim (drawer tanpa
              // ekspor) — confirmOrder fallback ke preview, jangan null diam.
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
          // Arsip best-effort: checkout TETAP sukses (produksi fallback lama).
          console.warn("Arsip desain order gagal:", orderRow.id, e?.message);
        }
      })
    );
    const order = { ...orderRow, items: validatedItems };

    // ALUR PENGUJIAN ADMIN (BYPASS PEMBAYARAN LANGSUNG)
    if (isAdminBypassActive) {
      if (adminDirectConfirm) {
        const bypassRef = `TEST-BYPASS-${nanoid(8).toUpperCase()}`;

        // 1. Konfirmasi order DULU (spawn tiket produksi + stok).
        const { confirmOrderPaid } = await import("@/lib/payments/confirmOrder");
        const confirmResult = await confirmOrderPaid(order.id, {
          via: `ADMIN_BYPASS (${sessionUser?.name || sessionUser?.email})`,
          paymentCode: "ADMIN_BYPASS",
          reference: `TEST-ORDER-${order.orderNumber}`,
          express: turnaroundTier === "EXPRESS_24H",
        });
        if (confirmResult === "not-pending" || confirmResult === "processing") {
          return NextResponse.json(
            { error: "Status order berubah/sedang diproses saat bypass. Muat ulang lalu coba lagi." },
            { status: 409 }
          );
        }

        // 2. Baru catat Payment lunas bypass (status enum yang valid).
        const { settlePaymentAfterConfirm } = await import("@/lib/payments/settlement");
        await settlePaymentAfterConfirm({
          orderId: order.id,
          orderNumber: order.orderNumber,
          amountIdr: computedTotalIdr,
          provider: "ADMIN_BYPASS",
          providerRef: bypassRef,
          method: "ADMIN_BYPASS",
          rawWebhookPayload: JSON.stringify({ via: "checkout-admin-bypass" }),
        });

        return NextResponse.json({
          success: true,
          orderId: order.id,
          orderNumber: order.orderNumber,
          amount: computedTotalIdr,
          status: "PAYMENT_CONFIRMED",
          invoiceUrl: `${siteUrl()}/orders/${order.id}`,
          isTestOrder: true,
          message: "Pesanan uji coba berhasil dibuat dengan bypass pembayaran. Status lunas & tiket produksi terbit di Kanban.",
        });
      } else {
        await db.insert(Payment).values({
          id: nanoid(),
          orderId: order.id,
          provider: "ADMIN_BYPASS",
          providerRef: `TEST-BYPASS-PENDING-${nanoid(6).toUpperCase()}`,
          amountIdr: computedTotalIdr,
          status: "PENDING",
        });

        return NextResponse.json({
          success: true,
          orderId: order.id,
          orderNumber: order.orderNumber,
          amount: computedTotalIdr,
          status: "DESIGN_REVIEW",
          invoiceUrl: `${siteUrl()}/orders/${order.id}`,
          isTestOrder: true,
          message: "Pesanan uji coba berhasil dibuat dalam antrean Review Desain (simulasi review).",
        });
      }
    }

    let chargeResult: any = null;
    let chargeError: string | undefined;
    if (isImmediatePayment) {
      if (useQrisMandiri) {
        try {
          const { generateDynamicQris } = await import("@/lib/payments/qrisDynamic");
          const dynamicQrString = generateDynamicQris(qrisStaticPayload, finalTotalIdr);
          const qrisRef = `QRIS-MANDIRI-${order.orderNumber}`;
          chargeResult = {
            qrString: dynamicQrString,
            reference: qrisRef,
            expiredAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
          };
          await withBusyRetry(() =>
            db.insert(Payment).values({
              id: nanoid(),
              orderId: order.id,
              provider: "QRIS_MANDIRI",
              providerRef: qrisRef,
              method: "QRIS_MANDIRI",
              amountIdr: finalTotalIdr,
              status: "PENDING",
            })
          );
        } catch (qrisErr: any) {
          chargeError = qrisErr?.message || "Gagal menerbitkan Dynamic QRIS Mandiri.";
          console.warn("[checkout] QRIS Mandiri charge failed:", chargeError);
        }
      } else {
        try {
          const { ipaymuProvider } = await import("@/lib/payments/ipaymu");
          if (ipaymuProvider.isConfigured()) {
            chargeResult = await ipaymuProvider.createCharge({
              orderId: order.id,
              orderNumber: order.orderNumber,
              amountIdr: finalTotalIdr,
              customer: {
                name: recipientName,
                phone: cleanPhone,
                email: (email || user?.email || "customer@kaoskami.biz.id").trim(),
              },
              paymentMethod: paymentMode === "redirect" ? "redirect" : "qris",
            });

            await withBusyRetry(() =>
              db.insert(Payment).values({
                id: nanoid(),
                orderId: order.id,
                provider: "IPAYMU",
                providerRef: chargeResult.reference,
                amountIdr: finalTotalIdr,
                status: "PENDING",
              })
            );
          } else {
            chargeError = "Konfigurasi gateway iPaymu belum aktif di server.";
          }
        } catch (chargeErr: any) {
          chargeError = chargeErr?.message || "Gateway iPaymu gagal menerbitkan QRIS.";
          console.warn("[checkout] Immediate payment charge failed, fallback to pending ref:", chargeError);
        }
      }
    }

    if (!chargeResult) {
      const pendingRef = `pending-${order.id}`;
      const defaultProvider = useQrisMandiri
        ? "QRIS_MANDIRI"
        : (process.env.PAYMENT_GATEWAY_PROVIDER || "IPAYMU").toUpperCase();
      await withBusyRetry(() =>
        db.insert(Payment).values({
          id: nanoid(),
          orderId: order.id,
          provider: defaultProvider,
          providerRef: pendingRef,
          amountIdr: finalTotalIdr,
          status: "PENDING",
        })
      );
    }

    const invoiceUrl = `${siteUrl()}/orders/${order.id}`;
    const { createOrderCancelToken } = await import("@/lib/orderCancelToken");
    const cancelToken = createOrderCancelToken(order.id);

    return NextResponse.json({
      success: true,
      orderId: order.id,
      orderNumber: order.orderNumber,
      amount: finalTotalIdr,
      uniqueCodeDiscountIdr,
      paymentProvider: useQrisMandiri ? "QRIS_MANDIRI" : "IPAYMU",
      status: initialStatus,
      paymentUrl: chargeResult?.paymentUrl || undefined,
      qrString: chargeResult?.qrString || undefined,
      qrImage: chargeResult?.qrImage || undefined,
      reference: chargeResult?.reference || undefined,
      expiredAt: chargeResult?.expiredAt || undefined,
      cancelToken,
      paymentError: chargeError,
      invoiceUrl,
      discountIdr,
      appliedCoupon,
      message: isImmediatePayment
        ? "Pesanan berhasil dibuat. Silakan selesaikan pembayaran via Payment Gateway."
        : "Pesanan masuk antrean review desain (tanpa charge). Link bayar tersedia setelah admin ACC — pantau via dashboard.",
    });
  } catch (error: any) {
    console.error("Checkout process error:", error);
    // Klaim idempotency yang belum di-seal (gagal sebelum order terbuat)
    // dilepas best-effort agar retry key sama tak terkunci 409 selama 10 mnt.
    await releaseIdemClaim();
    const status = error?.status === 400 || error?.status === 409 ? error.status : 500;
    return NextResponse.json({ error: error?.message || "Internal server error during checkout" }, { status });
  }
}
