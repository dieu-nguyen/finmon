import type { FastifyInstance } from "fastify";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { getPool } from "../../db/client.js";
import { httpError, tickerParam, userOf } from "../http.js";

const MAX_ITEMS = 500;
const MAX_NOTE = 20_000;

function utcNow(): Date {
  return new Date();
}

async function inTx<T>(fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const out = await fn(conn);
    await conn.commit();
    return out;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

function listBody(body: unknown): Record<string, unknown>[] {
  if (!Array.isArray(body)) throw httpError(400, "expected a list");
  if (body.length > MAX_ITEMS) throw httpError(400, `at most ${MAX_ITEMS} items`);
  return body.map((item) => {
    if (!item || typeof item !== "object") throw httpError(400, "invalid item");
    return item as Record<string, unknown>;
  });
}

function parseJson(raw: unknown): unknown {
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

async function drawings(userId: string, ticker: string) {
  const [rows] = await getPool().query<RowDataPacket[]>(
    "SELECT id, tool, points, style FROM drawing WHERE user_id = ? AND ticker = ? ORDER BY id",
    [userId, ticker],
  );
  return rows.map((r) => ({ id: r.id, tool: r.tool, points: parseJson(r.points), style: parseJson(r.style) }));
}

async function chartNotes(userId: string, ticker: string) {
  const [rows] = await getPool().query<RowDataPacket[]>(
    "SELECT id, `date`, price, text FROM chart_note WHERE user_id = ? AND ticker = ? ORDER BY id",
    [userId, ticker],
  );
  return rows.map((r) => ({ id: r.id, date: String(r.date), price: Number(r.price), text: r.text }));
}

async function pageNote(userId: string, ticker: string) {
  const [[row]] = await getPool().query<RowDataPacket[]>(
    "SELECT body, updated_at FROM user_page_note WHERE user_id = ? AND ticker = ?",
    [userId, ticker],
  );
  if (!row) return { ticker, body: "", updated_at: null };
  return { ticker, body: row.body, updated_at: new Date(row.updated_at).toISOString() };
}

export function registerAnnotationRoutes(app: FastifyInstance) {
  app.get("/api/symbols/:ticker/drawings", async (request) => drawings(userOf(request).id, tickerParam(request)));

  app.put("/api/symbols/:ticker/drawings", async (request) => {
    const u = userOf(request);
    const ticker = tickerParam(request);
    const items = listBody(request.body).map((item) => {
      const tool = String(item.tool ?? "").trim();
      if (!tool || tool.length > 32) throw httpError(400, "invalid tool");
      return [JSON.stringify(Array.isArray(item.points) ? item.points : []), JSON.stringify(item.style ?? {}), tool];
    });
    const now = utcNow();
    await inTx(async (conn) => {
      await conn.query("DELETE FROM drawing WHERE user_id = ? AND ticker = ?", [u.id, ticker]);
      for (const [points, style, tool] of items) {
        await conn.query(
          "INSERT INTO drawing (user_id, ticker, tool, points, style, created_at) VALUES (?, ?, ?, ?, ?, ?)",
          [u.id, ticker, tool, points, style, now],
        );
      }
    });
    return drawings(u.id, ticker);
  });

  app.get("/api/symbols/:ticker/chart-notes", async (request) => chartNotes(userOf(request).id, tickerParam(request)));

  app.put("/api/symbols/:ticker/chart-notes", async (request) => {
    const u = userOf(request);
    const ticker = tickerParam(request);
    const items = listBody(request.body).map((item) => {
      const day = String(item.date ?? "");
      const price = Number(item.price);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(price)) throw httpError(400, "invalid note");
      return [day, Math.round(price), String(item.text ?? "").slice(0, MAX_NOTE)] as const;
    });
    await inTx(async (conn) => {
      await conn.query("DELETE FROM chart_note WHERE user_id = ? AND ticker = ?", [u.id, ticker]);
      for (const [day, price, text] of items) {
        await conn.query("INSERT INTO chart_note (user_id, ticker, `date`, price, text) VALUES (?, ?, ?, ?, ?)", [
          u.id,
          ticker,
          day,
          price,
          text,
        ]);
      }
    });
    return chartNotes(u.id, ticker);
  });

  app.get("/api/symbols/:ticker/page-note", async (request) => pageNote(userOf(request).id, tickerParam(request)));

  app.put("/api/symbols/:ticker/page-note", async (request) => {
    const u = userOf(request);
    const ticker = tickerParam(request);
    const body = (request.body as { body?: unknown } | null)?.body;
    if (typeof body !== "string") throw httpError(400, "body is required");
    if (body.length > MAX_NOTE) throw httpError(400, "note is too long");
    const now = utcNow();
    await inTx(async (conn) => {
      await conn.query(
        `INSERT INTO user_page_note (user_id, ticker, body, updated_at) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE body = VALUES(body), updated_at = VALUES(updated_at)`,
        [u.id, ticker, body, now],
      );
      await conn.query("INSERT INTO user_page_note_revision (user_id, ticker, body, created_at) VALUES (?, ?, ?, ?)", [
        u.id,
        ticker,
        body,
        now,
      ]);
    });
    return pageNote(u.id, ticker);
  });
}
