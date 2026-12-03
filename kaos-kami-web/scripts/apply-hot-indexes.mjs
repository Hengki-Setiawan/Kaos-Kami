import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createClient } = require("@libsql/client/web");

function readEnvFile(filePath) {
  const out = {};
  if (!fs.existsSync(filePath)) return out;
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i > 0) {
      out[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^["']|["']$/g, "");
    }
  }
  return out;
}

const localEnv = readEnvFile(path.resolve(".env.local"));
const dbUrl = process.env.TURSO_DATABASE_URL || process.env.DATABASE_URL || localEnv.TURSO_DATABASE_URL || localEnv.DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN || localEnv.TURSO_AUTH_TOKEN;

if (!dbUrl || !authToken) {
  console.error("TURSO_DATABASE_URL/DATABASE_URL atau TURSO_AUTH_TOKEN tidak ditemukan.");
  process.exit(1);
}

const HOT_INDEX_STATEMENTS = [
  `CREATE INDEX IF NOT EXISTS "ProductionTask_orderId_idx" ON "ProductionTask"("orderId")`,
  `CREATE INDEX IF NOT EXISTS "Session_userId_idx" ON "Session"("userId")`,
  `CREATE INDEX IF NOT EXISTS "Session_expiresAt_idx" ON "Session"("expiresAt")`,
  `CREATE INDEX IF NOT EXISTS "Account_userId_idx" ON "Account"("userId")`,
  `CREATE INDEX IF NOT EXISTS "Address_userId_idx" ON "Address"("userId")`,
  `CREATE INDEX IF NOT EXISTS "CartItem_cartId_idx" ON "CartItem"("cartId")`,
  `CREATE INDEX IF NOT EXISTS "OrderItem_orderId_idx" ON "OrderItem"("orderId")`,
  `CREATE INDEX IF NOT EXISTS "OrderStatusEvent_orderId_idx" ON "OrderStatusEvent"("orderId")`,
  `CREATE INDEX IF NOT EXISTS "Order_createdAt_idx" ON "Order"("createdAt")`,
  `CREATE INDEX IF NOT EXISTS "Order_status_createdAt_idx" ON "Order"("status", "createdAt")`,
  `CREATE INDEX IF NOT EXISTS "Order_userId_createdAt_idx" ON "Order"("userId", "createdAt")`,
  `CREATE INDEX IF NOT EXISTS "Payment_status_idx" ON "Payment"("status")`,
  `CREATE INDEX IF NOT EXISTS "Design_userId_status_idx" ON "Design"("userId", "status")`,
  `CREATE INDEX IF NOT EXISTS "Verification_expiresAt_idx" ON "Verification"("expiresAt")`,
];

const client = createClient({ url: dbUrl, authToken });
try {
  for (const sqlStmt of HOT_INDEX_STATEMENTS) {
    await client.execute(sqlStmt);
  }
  const verify = await client.execute("SELECT name FROM sqlite_master WHERE type='index'");
  const existing = new Set(verify.rows.map((r) => String(r.name)));
  console.log(`Applied ${HOT_INDEX_STATEMENTS.length} hot indexes idempotently. Total indexes in DB: ${existing.size}`);
} finally {
  client.close();
}
