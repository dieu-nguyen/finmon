import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getPool } from "./client.js";
import { loadEnv } from "../config/env.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

async function main() {
  loadEnv();
  const pool = getPool();
  const name = "0001_v2_additive";
  let already = false;
  try {
    const [existing] = await pool.query("SELECT name FROM `_finmon_v2_migration` WHERE name = ?", [name]);
    already = Array.isArray(existing) && existing.length > 0;
  } catch {
    already = false;
  }
  if (already) {
    console.log("Migration already applied:", name);
    process.exit(0);
  }
  const sql = readFileSync(join(__dirname, "migrations", `${name}.sql`), "utf8");
  const statements = sql
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !s.startsWith("--"));
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const stmt of statements) {
      await conn.query(stmt);
    }
    await conn.query("INSERT INTO `_finmon_v2_migration` (name, applied_at) VALUES (?, UTC_TIMESTAMP())", [name]);
    await conn.commit();
    console.log("Applied migration", name);
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});