import { NextRequest, NextResponse } from "next/server";
import { asc, eq, notLike } from "drizzle-orm";
import { db } from "@/lib/db";
import { CatalogProduct } from "@/lib/drizzle-schema";
import { safeJsonArray } from "@/lib/json";
import { DEFAULT_CATALOG_STOCK, catalogStockKey, loadAllCatalogStockMap } from "@/lib/catalogStock";
import { checkRateLimitAsync, getClientIp, rateLimitHeaders } from "@/lib/security/rateLimiter";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  try {
    const rl = await checkRateLimitAsync(`catalog:ip:${getClientIp(req)}`, 300, 60);
    if (rl.isLimited) {
      return NextResponse.json({ error: "Terlalu sering." }, { status: 429, headers: rateLimitHeaders(rl, 60) });
    }
    const { searchParams } = new URL(req.url);
    const categoryId = searchParams.get("categoryId");
    const color = searchParams.get("color");
    const size = searchParams.get("size");
    const mode = searchParams.get("mode");

    const isFresh = mode === "studio" || searchParams.get("fresh") === "1";
    const cacheHeaders = isFresh
      ? { "Cache-Control": "no-store, no-cache, must-revalidate" }
      : { "Cache-Control": "public, max-age=15, s-maxage=45, stale-while-revalidate=120" };

    // 0. Mode Studio 3D: baca stok bahan baku kaos polos dari ProductVariant
    // Kecualikan SKU edisi grafis e-commerce lawas (`TS-TNG-LIMITED%`) agar
    // varian polos/heavyweight (`TS-BLK-HEAVY`, `HD-BLK-FLEECE`, `JK-TAC-COACH`) yang
    // dikelola admin di Stok & Harga 3D selalu sinkron 1:1 dengan Studio 3D.
    if (mode === "studio") {
      const studioBlanks = await db.query.ProductVariant.findMany({
        where: (t, { and, eq: eqFn }) => and(eqFn(t.isActive, true), notLike(t.sku, "TS-TNG-LIMITED%")),
        orderBy: (t, { asc: ascc }) => [ascc(t.categoryId), ascc(t.colorName), ascc(t.size)],
        limit: 1000,
        with: { category: { columns: { slug: true, name: true } } },
      });
      return NextResponse.json(
        { success: true, variants: studioBlanks },
        { headers: cacheHeaders }
      );
    }

    // 1. Cek koleksi CatalogProduct (distro e-commerce pakaian siap jadi Kaos Kami)
    const catalogProducts = await db
      .select()
      .from(CatalogProduct)
      .where(eq(CatalogProduct.isActive, true))
      .orderBy(asc(CatalogProduct.sortOrder));

    if (catalogProducts.length > 0) {
      const catStockMap = await loadAllCatalogStockMap();
      const sizeOrder: Record<string, number> = { XS: 0, S: 1, M: 2, L: 3, XL: 4, XXL: 5, XXXL: 6, "3XL": 6, "4XL": 7 };
      const distroVariants = catalogProducts
        .filter((cp) => {
          if (categoryId && cp.apparelSlug !== categoryId) return false;
          return true;
        })
        .map((cp) => {
          const rawSizes = (safeJsonArray(cp.sizes) as string[]) || ["M", "L"];
          const images = (safeJsonArray(cp.images) as string[]) || [];
          let parsedMockup3D: any = null;
          try {
            if (cp.tags) {
              const parsed = typeof cp.tags === "string" ? JSON.parse(cp.tags) : cp.tags;
              if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
                parsedMockup3D = parsed;
              }
            }
          } catch {}

          const sizePrices: Record<string, number> =
            parsedMockup3D?.sizePrices && typeof parsedMockup3D.sizePrices === "object"
              ? parsedMockup3D.sizePrices
              : {};

          const colorName =
            (typeof parsedMockup3D?.colorName === "string" && parsedMockup3D.colorName) ||
            (cp.slug.includes("orange") || cp.slug.includes("oranye") ? "Oranye" :
            cp.slug.includes("black") || cp.slug.includes("hitam") ? "Hitam" :
            cp.slug.includes("olive") || cp.slug.includes("hijau") ? "Hijau Olive" :
            cp.slug.includes("ecru") || cp.slug.includes("white") || cp.slug.includes("putih") ? "Putih Cotton" :
            cp.slug.includes("navy") ? "Navy" :
            cp.slug.includes("ash") || cp.slug.includes("grey") ? "Abu Misty" : "Hitam");

          const colorHex =
            cp.slug.includes("orange") || cp.slug.includes("oranye") ? "#E65100" :
            cp.slug.includes("black") || cp.slug.includes("hitam") ? "#121214" :
            cp.slug.includes("olive") || cp.slug.includes("hijau") ? "#3B4435" :
            cp.slug.includes("ecru") || cp.slug.includes("white") || cp.slug.includes("putih") ? "#EFECE6" :
            cp.slug.includes("navy") ? "#1A237E" :
            cp.slug.includes("ash") || cp.slug.includes("grey") ? "#B0B3B8" : "#121214";

          const sizes = rawSizes
            .map((sz) => {
              const normSz = sz.trim().toUpperCase();
              const sk = catalogStockKey(cp.id, normSz);
              const qty = catStockMap.has(sk) ? (catStockMap.get(sk) ?? 0) : DEFAULT_CATALOG_STOCK;
              const customPrice = Number(sizePrices[normSz]);
              const resolvedPrice =
                Number.isFinite(customPrice) && customPrice >= 1000 ? Math.floor(customPrice) : cp.basePriceIdr;
              return {
                size: normSz,
                priceIdr: resolvedPrice,
                stockQty: qty,
                variantId: `${cp.id}_${normSz}`,
                sku: `${cp.slug}-${normSz}`,
              };
            })
            .sort((a, b) => (sizeOrder[a.size] ?? 99) - (sizeOrder[b.size] ?? 99));

          const inStockSizes = sizes.filter((s) => s.stockQty > 0);
          const defaultOpt =
            inStockSizes.find((s) => s.size === "L") ||
            inStockSizes.find((s) => s.size === "M") ||
            inStockSizes[0] ||
            sizes[0];
          const totalStock = sizes.reduce((acc, s) => acc + (s.stockQty || 0), 0);

          const effectiveColorHex = parsedMockup3D?.colorHex || colorHex;
          const shopeeUrl = typeof parsedMockup3D?.shopeeUrl === "string" ? parsedMockup3D.shopeeUrl : null;
          const shopeeProductId =
            typeof parsedMockup3D?.shopeeProductId === "string" ? parsedMockup3D.shopeeProductId : null;

          return {
            id: cp.id,
            name: cp.name,
            priceIdr: defaultOpt?.priceIdr ?? cp.basePriceIdr,
            colorName,
            colorHex: effectiveColorHex,
            size: defaultOpt?.size || rawSizes[0] || "M",
            stockQty: totalStock,
            images: images.length > 0 ? images : ["/products/tshirt-orange-makassar.jpg"],
            isPreDesigned: true,
            isFeatured: Boolean(cp.isFeatured),
            tagline: cp.tagline,
            description: cp.description,
            shopeeUrl,
            shopeeProductId,
            tags: safeJsonArray(cp.tags),
            mockup3D: {
              colorHex: effectiveColorHex,
              frontDecalUrl: parsedMockup3D?.frontDecalUrl || null,
              backDecalUrl: parsedMockup3D?.backDecalUrl || null,
              printSize: parsedMockup3D?.printSize || "A4",
              printPosition: parsedMockup3D?.printPosition || "chest_center",
              mockupSnapshotUrl: parsedMockup3D?.mockupSnapshotUrl || null,
            },
            category: {
              slug: cp.apparelSlug,
              name: cp.tagline || cp.name,
            },
            sizes,
          };
        });

      return NextResponse.json(
        { success: true, variants: distroVariants },
        { headers: cacheHeaders }
      );
    }

    // 2. Fallback jika CatalogProduct kosong: baca varian predesigned lawas
    const variants = await db.query.ProductVariant.findMany({
      where: (t, { and, eq }) =>
        and(
          eq(t.isActive, true),
          eq(t.isPreDesigned, true),
          ...(categoryId ? [eq(t.categoryId, categoryId)] : []),
          ...(color ? [eq(t.colorHex, color)] : []),
          ...(size ? [eq(t.size, size)] : []),
        ),
      orderBy: (t, { desc }) => desc(t.createdAt),
      limit: 1000,
      with: { category: { columns: { slug: true, name: true, description: true } } },
    });

    // Saring produk pengujian (E2E) agar katalog hanya menampilkan produk e-commerce asli/placeholder
    const cleanVariants = variants.filter((v) => !v.name.startsWith("E2E"));
    const parsed = cleanVariants.map((v) => ({ ...v, images: safeJsonArray(v.images) }));

    // Grouping by name + colorHex + categoryId agar tiap produk hanya tampil 1 KARTU master di e-commerce
    const sizeOrder: Record<string, number> = { S: 1, M: 2, L: 3, XL: 4, XXL: 5 };
    const groupMap = new Map<string, any[]>();
    for (const v of parsed) {
      const key = `${v.name.trim().toLowerCase()}__${(v.colorHex || "").toLowerCase()}__${v.categoryId}`;
      if (!groupMap.has(key)) groupMap.set(key, []);
      groupMap.get(key)!.push(v);
    }

    const enriched = Array.from(groupMap.values()).map((siblings) => {
      // Prioritaskan ukuran L atau M sebagai display utama kartu
      const master = siblings.find((s) => s.size === "L") || siblings.find((s) => s.size === "M") || siblings[0];
      const sizes = siblings
        .map((s) => ({
          size: s.size,
          priceIdr: s.priceIdr,
          stockQty: s.stockQty,
          variantId: s.id,
          sku: s.sku,
        }))
        .sort((a, b) => (sizeOrder[a.size] || 99) - (sizeOrder[b.size] || 99));

      const totalStock = sizes.reduce((acc, s) => acc + (s.stockQty || 0), 0);

      return {
        ...master,
        stockQty: totalStock,
        sizes,
      };
    });

    return NextResponse.json({ success: true, variants: enriched }, { headers: cacheHeaders });
  } catch (e: any) {
    console.error("Catalog variants error:", e?.message);
    return NextResponse.json({ error: "Gagal memuat katalog" }, { status: 500 });
  }
}
