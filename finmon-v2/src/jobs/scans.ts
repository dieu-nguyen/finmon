import type { RowDataPacket } from "mysql2";
import { getPool } from "../db/client.js";
import { methodFor } from "../core/patterns/index.js";
import { detect, patternLookback } from "../core/patterns/named.js";
import type { Hit } from "../core/patterns/lookalike.js";
import type { Window } from "../core/patterns/windows.js";

export const WINDOW = 90;
const BOARDS = ["HOSE", "HNX", "UPCOM", "UPX"];

function marks(n: number): string {
  return Array.from({ length: n }, () => "?").join(",");
}

async function eligibleTickers(only: string[] | null): Promise<string[]> {
  if (only && !only.length) return [];
  const params: unknown[] = [...BOARDS];
  let sql = `SELECT ticker FROM symbol WHERE listed = 1 AND type IN ('stock','etf') AND board IN (${marks(BOARDS.length)})`;
  if (only) {
    sql += ` AND ticker IN (${marks(only.length)})`;
    params.push(...only);
  }
  const [rows] = await getPool().query<RowDataPacket[]>(sql, params);
  return rows.map((r) => String(r.ticker));
}

export async function latestAsOf(only: string[] | null): Promise<string | null> {
  const tickers = await eligibleTickers(only);
  if (!tickers.length) return null;
  const [[row]] = await getPool().query<RowDataPacket[]>(
    `SELECT MAX(\`date\`) AS d FROM daily_bar WHERE source = 'dnse' AND ticker IN (${marks(tickers.length)})`,
    tickers,
  );
  return row?.d ? String(row.d) : null;
}

type BarRow = { ticker: string; date: string; high: number; low: number; close: number; source: string };

function windowFromGroup(group: BarRow[], asOf: string, length: number): Window | null {
  group.sort((a, b) => a.date.localeCompare(b.date));
  if (group.length < WINDOW) return null;
  const newest = group[group.length - 1];
  if (newest.date !== asOf || newest.source !== "dnse") return null;
  const chosen = group.slice(-Math.max(length, WINDOW));
  return {
    closes: chosen.map((b) => Number(b.close)),
    window_start: chosen[0].date,
    window_end: chosen[chosen.length - 1].date,
    highs: chosen.map((b) => Number(b.high)),
    lows: chosen.map((b) => Number(b.low)),
    dates: chosen.map((b) => b.date),
  };
}

function daysBefore(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
}

/** Newest `take` bars per ticker. */
async function fetchBars(asOf: string, tickers: string[], take: number): Promise<Map<string, BarRow[]>> {
  const grouped = new Map<string, BarRow[]>();
  const add = (rows: RowDataPacket[]) => {
    for (const r of rows as BarRow[]) {
      const list = grouped.get(r.ticker) ?? [];
      list.push({ ...r, date: String(r.date) });
      grouped.set(r.ticker, list);
    }
  };
  // Ranking a ticker's whole history takes minutes on millions of bars, so rank a calendar span
  // that holds `take` sessions with room for holidays first.
  const span = Math.ceil((take * 7) / 5) + 45;
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT ticker, \`date\`, high, low, close, source FROM (
       SELECT ticker, \`date\`, high, low, close, source,
              ROW_NUMBER() OVER (PARTITION BY ticker ORDER BY \`date\` DESC) AS rn
       FROM daily_bar WHERE ticker IN (${marks(tickers.length)}) AND \`date\` > ? AND \`date\` <= ?
     ) ranked WHERE rn <= ?`,
    [...tickers, daysBefore(asOf, span), asOf, take],
  );
  add(rows);
  // A halt can leave fewer sessions in the span; those few read their newest bars by index.
  const short = tickers.filter((t) => (grouped.get(t)?.length ?? 0) < take);
  for (let i = 0; i < short.length; i += 200) {
    const chunk = short.slice(i, i + 200);
    chunk.forEach((t) => grouped.delete(t));
    const sql = chunk
      .map(
        () =>
          "(SELECT ticker, `date`, high, low, close, source FROM daily_bar WHERE ticker = ? AND `date` <= ? ORDER BY `date` DESC LIMIT ?)",
      )
      .join(" UNION ALL ");
    const [more] = await getPool().query<RowDataPacket[]>(
      sql,
      chunk.flatMap((t) => [t, asOf, take]),
    );
    add(more);
  }
  return grouped;
}

async function fetchWindows(asOf: string, tickers: string[], length: number): Promise<Record<string, Window>> {
  if (!tickers.length) return {};
  const grouped = await fetchBars(asOf, tickers, Math.max(length, WINDOW));
  const out: Record<string, Window> = {};
  for (const [ticker, group] of grouped) {
    const w = windowFromGroup(group, asOf, length);
    if (w) out[ticker] = w;
  }
  return out;
}

export async function loadWindows(
  asOf: string,
  only: string[] | null = null,
  length = WINDOW,
): Promise<{ windows: Record<string, Window>; eligible: number }> {
  const tickers = await eligibleTickers(only);
  const windows = await fetchWindows(asOf, tickers, length);
  return { windows, eligible: Object.keys(windows).length };
}

export async function loadOneWindow(ticker: string, length = WINDOW): Promise<Window | null> {
  const [[row]] = await getPool().query<RowDataPacket[]>(
    "SELECT MAX(`date`) AS d FROM daily_bar WHERE ticker = ? AND source = 'dnse'",
    [ticker],
  );
  if (!row?.d) return null;
  return (await fetchWindows(String(row.d), [ticker], length))[ticker] ?? null;
}

function errorText(err: unknown): string {
  return `${err instanceof Error ? err.constructor.name : "Error"}: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300);
}

async function insertHits(runId: number, patternId: number, hits: Hit[]): Promise<void> {
  for (const hit of hits) {
    await getPool().query(
      `INSERT INTO scan_hit (run_id, pattern_id, ticker, score, window_start, window_end, swings, state)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        runId,
        patternId,
        hit.ticker,
        hit.score,
        hit.window_start,
        hit.window_end,
        hit.swings ? JSON.stringify(hit.swings) : null,
        hit.state ?? null,
      ],
    );
  }
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Store an accepted run and queue it for cron; the Scans page polls the run until it leaves `accepted`. */
export async function acceptLookalike(patternId: number, requestedBy: string): Promise<number> {
  const [res] = await getPool().query<RowDataPacket[] & { insertId: number }>(
    `INSERT INTO scan_run (pattern_id, started_at, finished_at, status, eligible_count, compared_count, as_of, reference_compared, request)
     VALUES (?, ?, NULL, 'accepted', 0, 0, ?, 0, ?)`,
    [patternId, new Date(), today(), JSON.stringify({ mode: "lookalike" })],
  );
  const runId = (res as unknown as { insertId: number }).insertId;
  await getPool().query(
    "INSERT INTO job_request (job, payload, requested_by, created_at, status) VALUES ('lookalike_scan', ?, ?, ?, 'pending')",
    [JSON.stringify({ run_id: runId }), requestedBy, new Date()],
  );
  return runId;
}

async function failRun(runId: number, message: string): Promise<void> {
  await getPool().query(
    `UPDATE scan_run SET status = 'failed', finished_at = ?,
       request = JSON_SET(COALESCE(request, JSON_OBJECT()), '$.error', ?)
     WHERE id = ? AND status = 'accepted'`,
    [new Date(), message.slice(0, 300), runId],
  );
}

export async function executeLookalike(runId: number): Promise<{ status: string; hits: number }> {
  const [[run]] = await getPool().query<RowDataPacket[]>("SELECT id, pattern_id, status FROM scan_run WHERE id = ?", [runId]);
  if (!run || run.status !== "accepted") return { status: "skipped", hits: 0 };
  const [[pattern]] = await getPool().query<RowDataPacket[]>("SELECT id, kind, spec FROM pattern_def WHERE id = ?", [
    run.pattern_id,
  ]);
  if (!pattern) {
    await failRun(runId, "pattern missing");
    return { status: "failed", hits: 0 };
  }
  try {
    const asOf = (await latestAsOf(null)) ?? today();
    const { windows, eligible } = await loadWindows(asOf);
    const spec = typeof pattern.spec === "string" ? JSON.parse(pattern.spec) : (pattern.spec ?? {});
    const result = methodFor(String(pattern.kind))(spec, windows) as {
      hits: Hit[];
      compared_count: number;
      reference_compared: boolean;
      errors: readonly (readonly [string, string, string])[];
    };
    const errors = result.errors.map(([ticker, name, error]) => ({ ticker, pattern: name, error }));
    await getPool().query(
      `UPDATE scan_run SET status = 'ok', finished_at = ?, eligible_count = ?, compared_count = ?, as_of = ?,
         reference_compared = ?, request = JSON_SET(COALESCE(request, JSON_OBJECT()), '$.errors', CAST(? AS JSON))
       WHERE id = ?`,
      [new Date(), eligible, result.compared_count, asOf, result.reference_compared, JSON.stringify(errors), runId],
    );
    await insertHits(runId, Number(pattern.id), result.hits);
    return { status: "ok", hits: result.hits.length };
  } catch (err) {
    await failRun(runId, errorText(err));
    return { status: "failed", hits: 0 };
  }
}

export const MANUAL_PATTERN_NAME = "Named patterns";

async function manualPatternId(): Promise<number> {
  const [[row]] = await getPool().query<RowDataPacket[]>(
    "SELECT id FROM pattern_def WHERE name = ? AND kind = 'named' AND user_id IS NULL ORDER BY id LIMIT 1",
    [MANUAL_PATTERN_NAME],
  );
  if (row) return Number(row.id);
  const [res] = await getPool().query(
    "INSERT INTO pattern_def (user_id, name, kind, spec, schedule, enabled) VALUES (NULL, ?, 'named', ?, 'manual', 0)",
    [MANUAL_PATTERN_NAME, JSON.stringify({ manual: true })],
  );
  return (res as { insertId: number }).insertId;
}

/** One ticker, chosen patterns, scored inline: one window read and a few milliseconds of CPU. */
export async function scanNamedTicker(ticker: string, patterns: string[]): Promise<void> {
  const request: Record<string, unknown> = { mode: "ticker", patterns, scope: "ticker", tickers: [ticker] };
  const patternId = await manualPatternId();
  const window = await loadOneWindow(ticker, Math.max(...patterns.map(patternLookback)));
  const asOf = window?.window_end ?? today();
  const hits: Hit[] = [];
  const faults: { ticker: string; pattern: string; error: string }[] = [];
  if (window) {
    for (const name of patterns) {
      try {
        const found = detect(window, name);
        if (found) {
          hits.push({
            ticker,
            score: found.score,
            window_start: found.window_start,
            window_end: found.window_end,
            state: found.state,
            swings: found.swings as Hit["swings"],
            pattern: found.pattern,
          });
        }
      } catch (err) {
        faults.push({ ticker, pattern: name, error: errorText(err) });
      }
    }
  }
  request.compared = window ? [ticker] : [];
  request.errors = faults;
  const eligible = window ? 1 : 0;
  const now = new Date();
  const [res] = await getPool().query(
    `INSERT INTO scan_run (pattern_id, started_at, finished_at, status, eligible_count, compared_count, as_of, reference_compared, request)
     VALUES (?, ?, ?, 'ok', ?, ?, ?, 0, ?)`,
    [patternId, now, now, eligible, eligible, asOf, JSON.stringify(request)],
  );
  await insertHits((res as { insertId: number }).insertId, patternId, hits);
}
