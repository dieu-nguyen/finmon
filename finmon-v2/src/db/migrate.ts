import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { RowDataPacket } from "mysql2";
import { getPool } from "./client.js";
import { loadEnv } from "../config/env.js";

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), "migrations");

async function main() {
  loadEnv();
  const pool = getPool();
  await pool.query(
    "CREATE TABLE IF NOT EXISTS `_finmon_v2_migration` (`name` varchar(64) NOT NULL PRIMARY KEY, `applied_at` datetime NOT NULL)",
  );
  const [rows] = await pool.query<RowDataPacket[]>("SELECT name FROM `_finmon_v2_migration`");
  const applied = new Set(rows.map((r) => String(r.name)));
  const names = readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .map((f) => f.replace(/\.sql$/, ""))
    .sort();

  for (const name of names) {
    if (applied.has(name)) {
      console.log("Already applied:", name);
      continue;
    }
    const sql = readFileSync(join(migrationsDir, `${name}.sql`), "utf8");
    const statements = sql
      .split(";")
      .map((s) =>
        s
          .split("\n")
          .filter((line) => !line.trim().startsWith("--"))
          .join("\n")
          .trim(),
      )
      .filter((s) => s.length > 0);
    // MySQL DDL auto-commits, so a failed file leaves earlier statements applied; it is not marked done and must be fixed by hand.
    for (const stmt of statements) {
      await pool.query(stmt);
    }
    await pool.query("INSERT INTO `_finmon_v2_migration` (name, applied_at) VALUES (?, UTC_TIMESTAMP())", [name]);
    console.log("Applied:", name);
  }
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
