import type { FastifyInstance } from "fastify";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { getPool } from "../../db/client.js";
import { httpError, optionalDay, queryOf, userOf } from "../http.js";
import type { RequireFlag } from "./types.js";

const STARTING_CASH = 1_000_000_000;
const ACCOUNT_ID = 1;
const TRADEABLE = new Set(["stock", "etf"]);
const FILL_LIMIT = 20;
const ICT_OFFSET_MS = 7 * 3600 * 1000;

type Q = Pick<PoolConnection, "query">;

async function account(db: Q, lock = false) {
  await db.query("INSERT IGNORE INTO paper_account (id, cash, starting_cash) VALUES (?, ?, ?)", [
    ACCOUNT_ID,
    STARTING_CASH,
    STARTING_CASH,
  ]);
  const [[row]] = await db.query<RowDataPacket[]>(
    `SELECT cash, starting_cash FROM paper_account WHERE id = ?${lock ? " FOR UPDATE" : ""}`,
    [ACCOUNT_ID],
  );
  return { cash: Number(row.cash), starting_cash: Number(row.starting_cash) };
}

async function lastPrice(db: Q, ticker: string): Promise<number | null> {
  const [[snap]] = await db.query<RowDataPacket[]>("SELECT last FROM quote_snapshot WHERE ticker = ?", [ticker]);
  if (snap) return Number(snap.last);
  const [[bar]] = await db.query<RowDataPacket[]>(
    "SELECT close FROM daily_bar WHERE ticker = ? ORDER BY `date` DESC LIMIT 1",
    [ticker],
  );
  return bar ? Number(bar.close) : null;
}

function ictStart(day: string): Date {
  return new Date(Date.parse(`${day}T00:00:00Z`) - ICT_OFFSET_MS);
}

function nextDay(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

type FillQuery = { ticker?: string; from?: string | null; to?: string | null; result?: string };

async function snapshot(db: Q, f: FillQuery = {}) {
  const acct = await account(db);
  const where: string[] = [];
  const params: unknown[] = [];
  const result = f.result ?? "all";
  if (f.from && f.to && f.from > f.to) throw httpError(400, "invalid range");
  const code = (f.ticker ?? "").trim().toUpperCase();
  if (code) {
    where.push("ticker = ?");
    params.push(code);
  }
  if (f.from) {
    where.push("created_at >= ?");
    params.push(ictStart(f.from));
  }
  if (f.to) {
    where.push("created_at < ?");
    params.push(ictStart(nextDay(f.to)));
  }
  if (result === "win") where.push("realized_pnl > 0");
  else if (result === "lose") where.push("realized_pnl < 0");
  else if (result !== "all") throw httpError(400, "invalid result");
  const [fills] = await db.query<RowDataPacket[]>(
    `SELECT id, ticker, side, quantity, price, realized_pnl, created_at FROM paper_fill
     ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY id DESC LIMIT ?`,
    [...params, FILL_LIMIT],
  );
  const [[sum]] = await db.query<RowDataPacket[]>("SELECT COALESCE(SUM(realized_pnl), 0) AS n FROM paper_fill");
  const [positions] = await db.query<RowDataPacket[]>(
    `SELECT p.ticker, p.quantity, p.cost_basis, s.name FROM paper_position p
     LEFT JOIN symbol s ON s.ticker = p.ticker ORDER BY p.ticker`,
  );
  let marketValue = 0;
  let unrealized = 0;
  const outPositions = [];
  for (const pos of positions) {
    const qty = Number(pos.quantity);
    const cost = Number(pos.cost_basis);
    const avg = qty ? Math.floor(cost / qty) : 0;
    const last = (await lastPrice(db, String(pos.ticker))) ?? avg;
    const value = last * qty;
    const pnl = value - cost;
    marketValue += value;
    unrealized += pnl;
    outPositions.push({
      ticker: pos.ticker,
      name: pos.name ?? pos.ticker,
      quantity: qty,
      avg_cost: avg,
      last,
      market_value: value,
      unrealized_pnl: pnl,
      change_pct: avg ? ((last - avg) / avg) * 100 : null,
    });
  }
  const equity = acct.cash + marketValue;
  return {
    starting_cash: acct.starting_cash,
    cash: acct.cash,
    equity,
    market_value: marketValue,
    realized_pnl: Number(sum.n),
    unrealized_pnl: unrealized,
    total_pnl: equity - acct.starting_cash,
    positions: outPositions,
    fills: fills.map((r) => ({
      id: r.id,
      ticker: r.ticker,
      side: r.side,
      quantity: Number(r.quantity),
      price: Number(r.price),
      realized_pnl: Number(r.realized_pnl),
      created_at: new Date(r.created_at).toISOString(),
    })),
  };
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

export function registerPaperRoutes(app: FastifyInstance, requireFlag: RequireFlag) {
  const gate = async (request: Parameters<typeof userOf>[0]) => {
    const u = userOf(request);
    if (u.role !== "admin") throw httpError(404, "not found");
    await requireFlag(u, "trade");
  };

  app.get("/api/paper", async (request) => {
    await gate(request);
    const q = queryOf(request);
    return snapshot(getPool() as unknown as Q, {
      ticker: q.ticker,
      from: optionalDay(q.from, "from"),
      to: optionalDay(q.to, "to"),
      result: q.result ?? "all",
    });
  });

  app.post("/api/paper/orders", async (request) => {
    await gate(request);
    const body = (request.body ?? {}) as { side?: string; ticker?: string; quantity?: number };
    const side = body.side;
    const qty = Number(body.quantity);
    const ticker = String(body.ticker ?? "").trim().toUpperCase();
    if (side !== "buy" && side !== "sell") throw httpError(400, "invalid side");
    if (!Number.isInteger(qty) || qty < 1) throw httpError(400, "invalid quantity");
    await inTx(async (conn) => {
      const [[sym]] = await conn.query<RowDataPacket[]>("SELECT type FROM symbol WHERE ticker = ?", [ticker]);
      if (!sym) throw httpError(404, "unknown ticker");
      if (!TRADEABLE.has(String(sym.type))) throw httpError(400, "not tradeable");
      const price = await lastPrice(conn, ticker);
      if (price == null) throw httpError(400, "no last price");
      const acct = await account(conn, true);
      const [[pos]] = await conn.query<RowDataPacket[]>(
        "SELECT quantity, cost_basis FROM paper_position WHERE ticker = ? FOR UPDATE",
        [ticker],
      );
      let cash = acct.cash;
      let realized = 0;
      if (side === "buy") {
        const cost = qty * price;
        if (cash < cost) throw httpError(400, "insufficient cash");
        cash -= cost;
        await conn.query(
          `INSERT INTO paper_position (ticker, quantity, cost_basis) VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE quantity = quantity + VALUES(quantity), cost_basis = cost_basis + VALUES(cost_basis)`,
          [ticker, qty, cost],
        );
      } else {
        const held = pos ? Number(pos.quantity) : 0;
        if (held < qty) throw httpError(400, "insufficient shares");
        const basis = Number(pos.cost_basis);
        const soldCost = Math.floor((basis * qty) / held);
        realized = qty * price - soldCost;
        cash += qty * price;
        if (held === qty) await conn.query("DELETE FROM paper_position WHERE ticker = ?", [ticker]);
        else
          await conn.query("UPDATE paper_position SET quantity = ?, cost_basis = ? WHERE ticker = ?", [
            held - qty,
            basis - soldCost,
            ticker,
          ]);
      }
      await conn.query("UPDATE paper_account SET cash = ? WHERE id = ?", [cash, ACCOUNT_ID]);
      await conn.query(
        "INSERT INTO paper_fill (ticker, side, quantity, price, realized_pnl, cash_after, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [ticker, side, qty, price, realized, cash, new Date()],
      );
    });
    return snapshot(getPool() as unknown as Q);
  });

  app.post("/api/paper/reset", async (request) => {
    await gate(request);
    await inTx(async (conn) => {
      await account(conn, true);
      await conn.query("DELETE FROM paper_fill");
      await conn.query("DELETE FROM paper_position");
      await conn.query("UPDATE paper_account SET cash = starting_cash WHERE id = ?", [ACCOUNT_ID]);
    });
    return snapshot(getPool() as unknown as Q);
  });
}
