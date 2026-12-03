import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function loadEnvLocal() {
  const envPath = path.join(rootDir, ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const eqIdx = trimmed.indexOf("=");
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
  console.error("Missing TURSO_DATABASE_URL / TURSO_AUTH_TOKEN");
  process.exit(1);
}

const DUMMY_USER_IDS = [
  "zhHpskhS7EXEXvsL95nBI", // Tim Verifikasi iPaymu E2E
  "P2iyj9T_zcmEprdpK-USe", // demotes
  "kuXtu083ahjASGz1MOiiH", // demotes tes
  "fNiXIH1SJMyuJtgBN9aN2", // Uji Pembeli Real
  "FNP81MMo_gujNQbV-dAxP", // Uji Produksi
  "niOnqPrQlZbVCDf4CrIrK", // sdadaad
  "mvGee0WY3z18SE5AtYn-4", // hengku
  "EkdR1UVMUwODlf4YIe-bI", // hengki dummy phone
];

async function main() {
  const client = createClient({ url, authToken });

  // 1. Hapus produk placeholder lama di CatalogProduct (pertahankan hanya 9 produk Shopee)
  const delCatalog = await client.execute({
    sql: `DELETE FROM CatalogProduct WHERE id NOT LIKE 'catprod_shopee_%'`,
    args: [],
  });
  const delCatStock = await client.execute({
    sql: `DELETE FROM ShopConfig WHERE key LIKE 'catstock:%' AND key NOT LIKE 'catstock:catprod_shopee_%'`,
    args: [],
  });
  console.log("Deleted placeholder CatalogProduct:", delCatalog.rowsAffected, "| catstock keys:", delCatStock.rowsAffected);

  // 2. Bersihkan seluruh Order uji coba / dummy beserta tabel anak
  const ordRows = await client.execute(`SELECT id FROM "Order"`);
  const orderIds = ordRows.rows.map((r) => String(r.id));
  if (orderIds.length > 0) {
    const placeholders = orderIds.map(() => "?").join(",");
    for (const tbl of [
      "ProductionTask",
      "QcInspection",
      "Payment",
      "OrderStatusEvent",
      "OrderRefund",
      "OrderComplaint",
      "OrderItem",
    ]) {
      await client.execute({
        sql: `DELETE FROM "${tbl}" WHERE orderId IN (${placeholders})`,
        args: orderIds,
      });
    }
    const delOrders = await client.execute({
      sql: `DELETE FROM "Order" WHERE id IN (${placeholders})`,
      args: orderIds,
    });
    console.log("Deleted dummy Orders:", delOrders.rowsAffected);
  }

  // 3. Hapus seluruh desain test/dummy (TEST-*, E2E *, ORDERED, dll.)
  const delDesigns = await client.execute({
    sql: `DELETE FROM Design WHERE title LIKE 'TEST-%' OR title LIKE 'E2E %' OR title LIKE '%Testing Bypass%' OR title = 'Test Security Payload' OR title = 'test' OR title = 'Autosave Draft' OR status = 'ORDERED'`,
    args: [],
  });
  console.log("Deleted dummy Designs:", delDesigns.rowsAffected);

  // 4. Hapus chat dummy & stale verifications
  const delChat = await client.execute({
    sql: `DELETE FROM ChatMessage WHERE content LIKE '%KK-20261011-0842%'`,
    args: [],
  });
  const delVerif = await client.execute(`DELETE FROM Verification`);
  console.log("Deleted dummy chats:", delChat.rowsAffected, "| stale Verifications:", delVerif.rowsAffected);

  // 5. Hapus dummy/test User accounts (pertahankan 5 akun Owner/Admin/Customer asli)
  const uPh = DUMMY_USER_IDS.map(() => "?").join(",");
  for (const tbl of ["Session", "Account", "Address", "UserDevice", "UserPresence"]) {
    await client.execute({ sql: `DELETE FROM "${tbl}" WHERE userId IN (${uPh})`, args: DUMMY_USER_IDS }).catch(() => {});
  }
  const cartRows = await client.execute({ sql: `SELECT id FROM Cart WHERE userId IN (${uPh})`, args: DUMMY_USER_IDS });
  if (cartRows.rows.length > 0) {
    const cIds = cartRows.rows.map((r) => String(r.id));
    const cPh = cIds.map(() => "?").join(",");
    await client.execute({ sql: `DELETE FROM CartItem WHERE cartId IN (${cPh})`, args: cIds });
    await client.execute({ sql: `DELETE FROM Cart WHERE id IN (${cPh})`, args: cIds });
  }
  const delUsers = await client.execute({ sql: `DELETE FROM "User" WHERE id IN (${uPh})`, args: DUMMY_USER_IDS });
  console.log("Deleted dummy Users:", delUsers.rowsAffected);

  // 6. Reset kuota pemakaian kupon promo aktif ke 0 (bersih produksi)
  const resetCoupons = await client.execute(`UPDATE Coupon SET usedCount = 0`);
  console.log("Reset Coupon usedCount:", resetCoupons.rowsAffected);

  // Verifikasi akhir isi Turso
  const stats = await Promise.all([
    client.execute(`SELECT COUNT(*) AS c FROM CatalogProduct WHERE isActive = 1`),
    client.execute(`SELECT COUNT(*) AS c FROM "Order"`),
    client.execute(`SELECT COUNT(*) AS c FROM "User"`),
    client.execute(`SELECT COUNT(*) AS c FROM Design`),
    client.execute(`SELECT COUNT(*) AS c FROM ProductionTask`),
    client.execute(`SELECT COUNT(*) AS c FROM ProductVariant WHERE isPreDesigned = 0`),
    client.execute(`SELECT COUNT(*) AS c FROM ExpeditionZone`),
  ]);
  console.log("FINAL_DB_COUNTS:", {
    CatalogProduct: stats[0].rows[0]?.c,
    Orders: stats[1].rows[0]?.c,
    Users: stats[2].rows[0]?.c,
    Designs: stats[3].rows[0]?.c,
    ProductionTasks: stats[4].rows[0]?.c,
    StudioBlanks: stats[5].rows[0]?.c,
    ExpeditionZones: stats[6].rows[0]?.c,
  });

  client.close();
}

main().catch((e) => {
  console.error("Cleanup failed:", e);
  process.exit(1);
});
