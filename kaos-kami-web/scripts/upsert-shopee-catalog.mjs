import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function loadEnvLocal() {
  const envPath = path.join(rootDir, ".env.local");
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvLocal();

const url = process.env.TURSO_DATABASE_URL || process.env.DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;

if (!url || !authToken) {
  console.error("Missing TURSO_DATABASE_URL / TURSO_AUTH_TOKEN in environment or .env.local");
  process.exit(1);
}

const manifestPath = path.join(__dirname, "shopee-products.json");
const shopeeProducts = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

function slugify(text, shopeeId) {
  const base = String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${base}-${shopeeId.slice(-5)}`;
}

async function main() {
  const client = createClient({ url, authToken });
  const nowIso = new Date().toISOString();

  // Geser produk lama non-Shopee ke sortOrder >= 20 supaya 9 produk Shopee tampil terdepan
  await client.execute({
    sql: `UPDATE CatalogProduct SET sortOrder = sortOrder + 20 WHERE id NOT LIKE 'catprod_shopee_%' AND sortOrder < 20`,
    args: [],
  });

  let idx = 0;
  for (const p of shopeeProducts) {
    idx += 1;
    const id = `catprod_shopee_${p.shopeeId}`;
    const slug = slugify(p.name, p.shopeeId);
    const tagline = "Shopee Official Collection · Cotton Combed 24s DTF";
    const tagsObj = {
      colorHex: p.colorHex || "#18181B",
      colorName: p.colorName || "Hitam Pekat",
      frontDecalUrl: null,
      backDecalUrl: null,
      printSize: "A4",
      printPosition: "chest_center",
      mockupSnapshotUrl: p.images?.[0] || null,
      shopeeUrl: p.shopeeUrl,
      shopeeProductId: p.shopeeId,
      weightGrams: Number(p.weightGrams) || 160,
      sizePrices: p.sizePrices || {},
    };

    await client.execute({
      sql: `INSERT INTO CatalogProduct (
              id, slug, name, tagline, description, apparelSlug, basePriceIdr,
              images, sizes, tags, isFeatured, isActive, sortOrder, createdAt, updatedAt
            ) VALUES (?, ?, ?, ?, ?, 'tshirt', ?, ?, ?, ?, ?, 1, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              slug = excluded.slug,
              name = excluded.name,
              tagline = excluded.tagline,
              description = excluded.description,
              apparelSlug = excluded.apparelSlug,
              basePriceIdr = excluded.basePriceIdr,
              images = excluded.images,
              sizes = excluded.sizes,
              tags = excluded.tags,
              isFeatured = excluded.isFeatured,
              isActive = 1,
              sortOrder = excluded.sortOrder,
              updatedAt = excluded.updatedAt`,
      args: [
        id,
        slug,
        p.name,
        tagline,
        p.description || "",
        Number(p.basePriceIdr) || 79000,
        JSON.stringify(p.images || []),
        JSON.stringify(p.sizes || ["M", "L", "XL", "XXL"]),
        JSON.stringify(tagsObj),
        idx <= 6 ? 1 : 0,
        idx,
        nowIso,
        nowIso,
      ],
    });

    // Upsert per-size stok persis dari Shopee ke ShopConfig (`catstock:<cpId>:<SIZE>`)
    for (const [sz, qtyRaw] of Object.entries(p.sizeStocks || {})) {
      const szKey = `catstock:${id}:${String(sz).trim().toUpperCase()}`;
      const qtyVal = String(Math.max(0, Math.floor(Number(qtyRaw) || 0)));
      await client.execute({
        sql: `INSERT INTO ShopConfig (key, value, updatedAt) VALUES (?, ?, ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = excluded.updatedAt`,
        args: [szKey, qtyVal, nowIso],
      });
    }

    console.log(`[OK] ${idx}. ${id} -> ${p.name} (Rp ${p.basePriceIdr}, sizes: ${(p.sizes || []).join(",")})`);
  }

  const countRes = await client.execute(`SELECT COUNT(*) AS cnt FROM CatalogProduct WHERE isActive = 1`);
  console.log(`Total active CatalogProduct rows in Turso: ${countRes.rows[0]?.cnt}`);
  client.close();
}

main().catch((err) => {
  console.error("Failed upserting Shopee catalog:", err);
  process.exit(1);
});
