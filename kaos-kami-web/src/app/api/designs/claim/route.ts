import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { nanoid } from 'nanoid';
import { db } from '@/lib/db';
import { Design, ShopConfig } from '@/lib/drizzle-schema';
import { and, eq, ne, sql } from 'drizzle-orm';
import { getAuthenticatedUser } from '@/lib/security/authGuard';
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";
import { DecalLayerSchema, ApparelSlugSchema } from "@/lib/schemas/design";

const ClaimDesignSchema = z.object({
  title: z.string().min(1).max(60),
  // SSOT slug (K-B): terima alias legacy jacket→shirt, tolak asing 400.
  apparelSlug: ApparelSlugSchema,
  colorHex: z.string().regex(/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/),
  colorName: z.string().min(1).max(40),
  size: z.string().min(1).max(10),
  decals: z.array(DecalLayerSchema).max(10).default([]),
  calculatedPriceIdr: z.number().int().positive().max(100_000_000).default(149000),
});

const ClaimPayloadSchema = z.object({
  designs: z.array(ClaimDesignSchema).min(1).max(20),
});

/**
 * Klaim desain guest (localStorage) ke akun yang baru login.
 * Menggantikan stub lama yang selalu return claimed:0.
 */
export async function POST(req: NextRequest) {
  try {
    const rl = await checkRateLimitAsync(`claim:ip:${getClientIp(req)}`, 5, 300);
    if (rl.isLimited) {
      return NextResponse.json({ error: "Terlalu banyak klaim." }, { status: 429, headers: rateLimitHeaders(rl, 5) });
    }
    const user = await getAuthenticatedUser().catch(() => null);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized: silakan login" }, { status: 401 });
    }
    const validation = ClaimPayloadSchema.safeParse(await req.json().catch(() => ({})));
    if (!validation.success) {
      return NextResponse.json({ error: validation.error.errors[0]?.message }, { status: 400 });
    }
    let claimed = 0;
    const { calculate6VariablePrice } = await import("@/lib/pricingEngine");
    const { PRODUCT_COLORS } = await import("@/lib/constants");
    const cfgRow = await db.query.ShopConfig.findFirst({
      where: (t, { eq: eqCol }) => eqCol(t.key, "max_designs_per_user"),
    }).catch(() => null);
    const maxDesigns = Math.max(1, Math.min(200, Number(cfgRow?.value) || 30));
    const countRows = await db
      .select({ cnt: sql<number>`count(*)` })
      .from(Design)
      .where(and(eq(Design.userId, user.id), ne(Design.status, "ORDERED")))
      .catch(() => [{ cnt: 0 }]);
    let currentCount = Number(countRows[0]?.cnt ?? 0);

    for (const d of validation.data.designs) {
      if (currentCount >= maxDesigns) break;
      const category = await db.query.ApparelCategory.findFirst({
        where: (t, { eq }) => eq(t.slug, d.apparelSlug),
      });
      if (!category) continue;
      // Harga dihitung ULANG di server (audit: calculatedPriceIdr client bisa
      // diedit di localStorage → klaim harga murah).
      let serverPrice = 149000;
      try {
        const matched = PRODUCT_COLORS.find(
          (c: any) => String(c.hex).toLowerCase() === String(d.colorHex).toLowerCase()
        );
        const pricing = calculate6VariablePrice({
          apparelSlug: d.apparelSlug as any,
          size: d.size,
          colorHex: d.colorHex,
          isSpecialPigment: !!matched?.isSpecialPigment,
          decals: d.decals || [],
          quantity: 1,
        });
        serverPrice = pricing.totalPriceIdr;
      } catch {
        continue;
      }
      await db.insert(Design).values({
        id: nanoid(),
        userId: user.id,
        categoryId: category.id,
        title: d.title,
        colorHex: d.colorHex,
        colorName: d.colorName,
        size: d.size,
        decals: JSON.stringify(d.decals || []),
        calculatedPriceIdr: serverPrice,
        priceBreakdown: JSON.stringify({ claimedFrom: "guest" }),
        status: "SAVED",
      });
      claimed++;
      currentCount++;
    }
    return NextResponse.json({ success: true, claimed });
  } catch(e:any){ return NextResponse.json({ error: e.message }, { status: 500 }); }
}
