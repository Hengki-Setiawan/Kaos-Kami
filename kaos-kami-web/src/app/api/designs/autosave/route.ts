import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { nanoid } from 'nanoid';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { Design } from '@/lib/drizzle-schema';
import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";
import { ApparelSlugSchema } from "@/lib/schemas/design";

const AutosaveDecalSchema = z.object({
  id: z.string().max(64),
  url: z.string().max(2_500_000).default(""),
  name: z.string().default("Grafis"),
  targetSide: z.enum(["front", "back", "left_sleeve", "right_sleeve", "side_left", "side_right", "hood"]),
  x: z.number().min(-0.75).max(0.75),
  y: z.number().min(-0.75).max(0.75),
  scale: z.number().min(0.02).max(1.5),
  rotation: z.number().min(-180).max(180),
  opacity: z.number().min(0).max(1),
  printPx: z
    .object({
      w: z.number().int().positive().max(8000),
      h: z.number().int().positive().max(8000),
    })
    .optional(),
  textMetadata: z
    .object({
      text: z.string().max(500),
      fontId: z.string().max(64),
      color: z.string().max(32),
    })
    .optional(),
});

const AutosaveSchema = z.object({
  editingDesignId: z.string().max(64).optional(),
  apparelSlug: ApparelSlugSchema,
  colorHex: z.string().regex(/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/).optional(),
  colorName: z.string().max(40).optional(),
  size: z.string().max(10).optional(),
  decals: z.array(AutosaveDecalSchema).max(10).optional(),
  studioTheme: z.string().max(20).optional(),
  materialFinishSlug: z.string().max(40).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const rl = await checkRateLimitAsync(`autosave:ip:${getClientIp(req)}`, 120, 60);
    if (rl.isLimited) {
      return NextResponse.json({ error: "Autosave dibatasi." }, { status: 429, headers: rateLimitHeaders(rl, 120) });
    }
    const body = await req.json().catch(() => ({}));
    const parsed = AutosaveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ success: false, autosaved: false, error: "Payload autosave tidak valid" }, { status: 400 });
    }
    const { editingDesignId, apparelSlug, colorHex, colorName, size, decals, studioTheme, materialFinishSlug } = parsed.data;
    if (!apparelSlug) return NextResponse.json({ success: true, autosaved: true });

    // Try to get session — if guest, just ack (offline-first)
    let userId: string | null = null;
    try {
      const session = await auth.api.getSession({ headers: await headers() });
      userId = (session?.user as any)?.id || null;
    } catch { }

    if (userId) {
      // Jika user sedang mengedit desain tersimpan (SAVED), JANGAN buat baris draft baru
      // agar tidak menduplikasi koleksi user tanpa izin (sesuai instruksi owner).
      if (editingDesignId) {
        const targetDesign = await db.query.Design.findFirst({
          where: (t, { and, eq }) => and(eq(t.id, editingDesignId), eq(t.userId, userId)),
        });
        if (targetDesign && targetDesign.status === "SAVED") {
          // Desain tersimpan hanya disimpan saat user menekan tombol SIMPAN secara eksplisit.
          return NextResponse.json({ success: true, autosaved: true, savedDesignEditing: true });
        }
      }

      // Find or create DRAFT design for this user (latest)
      const category = await db.query.ApparelCategory.findFirst({
        where: (t, { eq }) => eq(t.slug, apparelSlug),
      });
      if (category) {
        const existingDraft = await db.query.Design.findFirst({
          where: (t, { and, eq }) => and(eq(t.userId, userId), eq(t.status, 'DRAFT')),
          orderBy: (t, { desc }) => desc(t.updatedAt),
        });
        const decalsStr = JSON.stringify(decals || []);
        const priceBreakdownStr = JSON.stringify({ autosave: true });
        if (existingDraft) {
          await db
            .update(Design)
            .set({
              categoryId: category.id,
              colorHex: colorHex || '#121214',
              colorName: colorName || 'Obsidian Black',
              size: size || 'L',
              materialFinishSlug: materialFinishSlug || 'combed-cotton',
              decals: decalsStr,
              studioTheme: studioTheme || 'gallery',
              priceBreakdown: priceBreakdownStr,
            })
            .where(eq(Design.id, existingDraft.id));
        } else {
          await db.insert(Design).values({
            id: nanoid(),
            userId,
            categoryId: category.id,
            title: 'Autosave Draft',
            colorHex: colorHex || '#121214',
            colorName: colorName || 'Obsidian Black',
            size: size || 'L',
            materialFinishSlug: materialFinishSlug || 'combed-cotton',
            decals: decalsStr,
            studioTheme: studioTheme || 'gallery',
            calculatedPriceIdr: 149000,
            priceBreakdown: priceBreakdownStr,
            status: 'DRAFT',
          });
        }
      }
    }

    return NextResponse.json({ success: true, autosaved: true, persisted: !!userId });
  } catch (e: any) { return NextResponse.json({ error: e.message }, { status: 500 }); }
}
