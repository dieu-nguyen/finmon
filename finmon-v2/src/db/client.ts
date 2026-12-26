import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { loadEnv } from "../config/env.js";
import * as schema from "./schema.js";

let pool: mysql.Pool | null = null;
let db: ReturnType<typeof drizzle> | null = null;

export function getPool(): mysql.Pool {
  if (!pool) {
    const env = loadEnv();
    pool = mysql.createPool(env.DATABASE_URL);
  }
  return pool;
}

export function getDb() {
  if (!db) {
    db = drizzle(getPool(), { schema, mode: "default" });
  }
  return db;
}

export async function withLock(name: string, fn: () => Promise<void>): Promise<boolean> {
  const conn = await getPool().getConnection();
  try {
    const [rows] = await conn.query<mysql.RowDataPacket[]>("SELECT GET_LOCK(?, 0) AS ok", [name]);
    const ok = rows[0]?.ok === 1;
    if (!ok) return false;
    await fn();
    return true;
  } finally {
    await conn.query("SELECT RELEASE_LOCK(?)", [name]);
    conn.release();
  }
}