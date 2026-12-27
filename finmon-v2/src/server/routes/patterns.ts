import type { FastifyInstance } from "fastify";
import type { RowDataPacket } from "mysql2";
import { PATTERN_LABELS, PATTERNS } from "../../core/patterns/named.js";
import { getPool } from "../../db/client.js";
import { acceptLookalike, scanNamedTicker } from "../../jobs/scans.js";
import { companyFacts, quoteFacts, userWatchlist } from "../../services/symbols.js";
import { httpError, optionalInt, queryOf, tickerParam, userOf } from "../http.js";
import type { RequireFlag } from "./types.js";

const CHART_BEFORE = 15;
const CHART_AFTER = 25;

type Json = Record<string, unknown>;
type RunRow = {
  id: number;
  pattern_id: number;
  started_at: Date;
  finished_at: Date | null;
  status: string;
  as_of: string;
  reference_compared: number;
  request: Json | null;
};
type HitRow = {
  id: number;
  run_id: number;
  ticker: string;
  score: number;
  window_start: string;
  window_end: string;
  swings: Json | null;
  state: string | null;
};

function json(raw: unknown): Json | null {
  if (raw == null) return null;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as Json;
    } catch {
      return null;
    }
  }
  return raw as Json;
}

function marks(n: number): string {
  return Array.from({ length: n }, () => "?").join(",");
}

function patternOf(hit: HitRow): string {
  const p = hit.swings?.pattern;
  return typeof p === "string" ? p : "";
}

function day(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length < 10) return null;
  return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : null;
}

/** Last swing, or the confirming close when that close is later. */
function anchorDate(hit: HitRow): string | null {
  let latest: string | null = null;
  const points = hit.swings?.points;
  if (Array.isArray(points)) {
    for (const p of points) {
      const d = day((p as Json | null)?.date);
      if (d && (!latest || d > latest)) latest = d;
    }
  }
  const confirmed = day(hit.swings?.confirmed_on);
  if (confirmed && (!latest || confirmed > latest)) latest = confirmed;
  return latest;
}

function sessionsBehind(anchor: string | null, dates: string[]): number | null {
  if (!anchor) return null;
  return dates.filter((d) => d > anchor).length;
}

function scanFaults(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    const r = (item ?? {}) as Json;
    const ticker = String(r.ticker ?? "").trim().toUpperCase();
    const pattern = String(r.pattern ?? "").trim();
    const error = String(r.error ?? "").trim();
    return ticker && pattern && error ? [{ ticker, pattern, error }] : [];
  });
}

function stringList(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.map((x) => String(x).trim()).filter(Boolean) : [];
}

function chosenPatterns(raw: unknown): string[] {
  const wanted = new Set<string>();
  for (const name of stringList(raw)) {
    if (!(PATTERNS as readonly string[]).includes(name)) throw httpError(400, "unknown pattern");
    wanted.add(name);
  }
  if (!wanted.size) throw httpError(400, "select a pattern");
  return PATTERNS.filter((p) => wanted.has(p));
}

async function runs(where: string, params: unknown[]): Promise<RunRow[]> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT id, pattern_id, started_at, finished_at, status, as_of, reference_compared, request FROM scan_run ${where}`,
    params,
  );
  return rows.map((r) => ({ ...(r as RunRow), as_of: String(r.as_of), request: json(r.request) }));
}

async function hitsOfRuns(runIds: number[]): Promise<HitRow[]> {
  if (!runIds.length) return [];
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT id, run_id, ticker, score, window_start, window_end, swings, state FROM scan_hit WHERE run_id IN (${marks(runIds.length)})`,
    runIds,
  );
  return rows.map((r) => ({
    ...(r as HitRow),
    score: Number(r.score),
    window_start: String(r.window_start),
    window_end: String(r.window_end),
    swings: json(r.swings),
  }));
}

function coveredTickers(run: RunRow, hitTickers: Set<string>): Set<string> {
  const req = run.request ?? {};
  const upper = (raw: unknown) => new Set(stringList(raw).map((t) => t.toUpperCase()));
  if (Array.isArray(req.compared)) return upper(req.compared);
  if (req.mode === "ticker" || req.scope === "subset") return upper(req.tickers);
  if (req.mode === "market") return new Set(hitTickers);
  return new Set();
}

type TickerResult = { run: RunRow; hits: HitRow[] };

/**
 * Latest ok named run for each (ticker, pattern), from stored rows only. A pair a run listed in
 * `request.errors` was not scored, so an older hit for that pair stays.
 */
async function combinedNamed(): Promise<Map<string, TickerResult>> {
  const all = (await runs("WHERE status = 'ok' AND request IS NOT NULL ORDER BY id DESC", [])).filter((r) =>
    ["market", "ticker"].includes(String(r.request?.mode)),
  );
  const view = new Map<string, TickerResult>();
  if (!all.length) return view;
  const byRun = new Map<number, HitRow[]>();
  for (const hit of await hitsOfRuns(all.map((r) => r.id))) {
    const list = byRun.get(hit.run_id) ?? [];
    list.push(hit);
    byRun.set(hit.run_id, list);
  }
  const assigned = new Map<string, HitRow[]>();
  const newest = new Map<string, RunRow>();
  for (const run of all) {
    const rows = byRun.get(run.id) ?? [];
    const covered = coveredTickers(run, new Set(rows.map((h) => h.ticker.toUpperCase())));
    const patterns = new Set(stringList(run.request?.patterns));
    const failed = new Set(scanFaults(run.request?.errors).map((f) => `${f.ticker}|${f.pattern}`));
    if (!covered.size || !patterns.size) continue;
    const grouped = new Map<string, HitRow[]>();
    for (const hit of rows) {
      const p = patternOf(hit);
      if (!patterns.has(p)) continue;
      const key = `${hit.ticker.toUpperCase()}|${p}`;
      grouped.set(key, [...(grouped.get(key) ?? []), hit]);
    }
    for (const symbol of covered) {
      let spoke = false;
      for (const p of patterns) {
        const key = `${symbol}|${p}`;
        if (assigned.has(key) || failed.has(key)) continue;
        assigned.set(key, grouped.get(key) ?? []);
        spoke = true;
      }
      if (spoke && !newest.has(symbol)) newest.set(symbol, run);
    }
  }
  const pending = new Map<string, HitRow[]>([...newest.keys()].map((s) => [s, []]));
  for (const [key, rows] of assigned) pending.get(key.split("|")[0])?.push(...rows);
  for (const [symbol, run] of newest) {
    const kept = pending.get(symbol) ?? [];
    kept.sort(byScore);
    view.set(symbol, { run, hits: kept });
  }
  return view;
}

function byScore(a: HitRow, b: HitRow): number {
  if (b.score !== a.score) return b.score - a.score;
  if (a.ticker !== b.ticker) return a.ticker.localeCompare(b.ticker);
  return patternOf(a).localeCompare(patternOf(b));
}

async function newestDates(tickers: string[], limit: number): Promise<Map<string, string[]>> {
  const unique = [...new Set(tickers.map((t) => t.toUpperCase()))];
  const out = new Map<string, string[]>();
  if (!unique.length || limit <= 0) return out;
  const sql = unique
    .map(() => "(SELECT ticker, `date` FROM daily_bar WHERE ticker = ? ORDER BY `date` DESC LIMIT ?)")
    .join(" UNION ALL ");
  const params = unique.flatMap((t) => [t, limit]);
  const [rows] = await getPool().query<RowDataPacket[]>(sql, params);
  for (const r of rows) out.set(String(r.ticker), [...(out.get(String(r.ticker)) ?? []), String(r.date)]);
  return out;
}

async function datesAfter(tickers: string[], earliest: string): Promise<Map<string, string[]>> {
  const unique = [...new Set(tickers)];
  const out = new Map<string, string[]>();
  if (!unique.length) return out;
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT ticker, \`date\` FROM daily_bar WHERE ticker IN (${marks(unique.length)}) AND \`date\` > ?`,
    [...unique, earliest],
  );
  for (const r of rows) out.set(String(r.ticker), [...(out.get(String(r.ticker)) ?? []), String(r.date)]);
  return out;
}

async function applyRightEdge(
  hits: HitRow[],
  sessions: number,
  anchorOf: (hit: HitRow) => string | null = anchorDate,
): Promise<HitRow[]> {
  const dates = await newestDates(
    hits.map((h) => h.ticker),
    sessions + 1,
  );
  return hits.filter((h) => {
    const anchor = anchorOf(h);
    if (!anchor) return false;
    return (dates.get(h.ticker.toUpperCase()) ?? []).filter((d) => d > anchor).length <= sessions;
  });
}

async function symbolNames(tickers: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(tickers)];
  if (!unique.length) return new Map();
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT ticker, name FROM symbol WHERE ticker IN (${marks(unique.length)})`,
    unique,
  );
  return new Map(rows.map((r) => [String(r.ticker), String(r.name)]));
}

function scannedAt(run: RunRow | undefined): string | null {
  if (!run) return null;
  return new Date(run.finished_at ?? run.started_at).toISOString();
}

function patternOut(r: RowDataPacket) {
  return { id: r.id, name: r.name, kind: r.kind, schedule: r.schedule, enabled: Boolean(r.enabled), spec: json(r.spec) ?? {} };
}

function patternFields(body: Json) {
  const name = String(body.name ?? "").trim();
  if (!name) throw httpError(400, "name is required");
  if (name.length > 255) throw httpError(400, "name is too long");
  const enabled = body.enabled == null ? true : Boolean(body.enabled);
  const kind = body.kind ?? "lookalike";
  if (kind === "named") {
    const pattern = String(body.pattern ?? "").trim();
    if (!(PATTERNS as readonly string[]).includes(pattern)) throw httpError(400, "unknown pattern");
    return { name, kind: "named", spec: { pattern }, enabled };
  }
  if (kind !== "lookalike") throw httpError(400, "unknown kind");
  const reference = String(body.reference ?? "").trim().toUpperCase();
  if (!reference) throw httpError(400, "reference is required");
  const minScore = body.min_score == null ? 0.85 : Number(body.min_score);
  const topK = body.top_k == null ? 20 : Number(body.top_k);
  if (!Number.isFinite(minScore) || minScore < -1 || minScore > 1) throw httpError(400, "min_score must be between -1 and 1");
  if (!Number.isInteger(topK) || topK < 1) throw httpError(400, "top_k must be at least 1");
  return { name, kind: "lookalike", spec: { reference, min_score: minScore, top_k: topK }, enabled };
}

async function ownPattern(userId: string, id: number): Promise<RowDataPacket> {
  const [[row]] = await getPool().query<RowDataPacket[]>(
    "SELECT id, name, kind, schedule, enabled, spec FROM pattern_def WHERE id = ? AND user_id = ?",
    [id, userId],
  );
  if (!row) throw httpError(404, "unknown pattern");
  return row;
}

async function queueFirstRun(userId: string, row: RowDataPacket): Promise<void> {
  const spec = json(row.spec) ?? {};
  if (row.kind !== "lookalike" || !row.enabled || !String(spec.reference ?? "").trim()) return;
  const [[pending]] = await getPool().query<RowDataPacket[]>(
    "SELECT id FROM scan_run WHERE pattern_id = ? AND status = 'accepted' LIMIT 1",
    [row.id],
  );
  if (!pending) await acceptLookalike(Number(row.id), userId);
}

async function namedMarket(
  userId: string,
  opts: { pattern: string; ticker: string; state: string; rightEdge: number | null },
) {
  const view = await combinedNamed();
  let hits = [...view.values()].flatMap((r) => r.hits).sort(byScore);
  const times = new Map<number, string | null>();
  const runIds = [...new Set(hits.map((h) => h.run_id))];
  if (runIds.length) for (const r of await runs(`WHERE id IN (${marks(runIds.length)})`, runIds)) times.set(r.id, scannedAt(r));
  const pattern = opts.pattern.trim();
  const ticker = opts.ticker.trim().toUpperCase();
  if (pattern || ticker || opts.state !== "all") {
    hits = hits.filter(
      (h) =>
        (!pattern || patternOf(h) === pattern) &&
        (!ticker || h.ticker.toUpperCase().includes(ticker)) &&
        (opts.state === "all" || (h.state ?? "") === opts.state),
    );
  }
  if (opts.rightEdge != null) hits = await applyRightEdge(hits, opts.rightEdge);
  const [marketRun] = await runs(
    "WHERE status = 'ok' AND request IS NOT NULL AND JSON_UNQUOTE(JSON_EXTRACT(request, '$.mode')) = 'market' ORDER BY id DESC LIMIT 1",
    [],
  );
  const [pendingRun] = await runs(
    "WHERE request IS NOT NULL AND JSON_UNQUOTE(JSON_EXTRACT(request, '$.mode')) = 'market' ORDER BY id DESC LIMIT 1",
    [],
  );
  if (!marketRun && !pendingRun && !hits.length && !view.size) {
    return { as_of: null, patterns: [], scope: "all", tickers: [], hits: [], run_id: null, status: null, error: null, errors: [] };
  }
  const source = pendingRun ?? marketRun;
  const req = source?.request ?? {};
  const tickers = hits.map((h) => h.ticker.toUpperCase());
  const [names, quotes, companies, pinned] = await Promise.all([
    symbolNames(tickers),
    quoteFacts(tickers),
    companyFacts(tickers),
    userWatchlist(userId),
  ]);
  const anchors = new Map(hits.map((h) => [h.id, anchorDate(h)]));
  const known = [...anchors.values()].filter((d): d is string => d != null).sort();
  const after = known.length ? await datesAfter(tickers, known[0]) : new Map<string, string[]>();
  return {
    as_of: marketRun?.as_of ?? null,
    patterns: stringList(req.patterns),
    scope: req.scope === "subset" ? "subset" : "all",
    tickers: stringList(req.tickers),
    hits: hits.map((h) => {
      const symbol = h.ticker.toUpperCase();
      const q = quotes.get(symbol);
      const c = companies.get(symbol);
      return {
        ticker: h.ticker,
        name: names.get(h.ticker) ?? h.ticker,
        score: h.score,
        window_start: h.window_start,
        window_end: h.window_end,
        state: h.state,
        swings: h.swings,
        pattern: patternOf(h) || null,
        run_id: h.run_id,
        scanned_at: times.get(h.run_id) ?? null,
        sessions_behind: sessionsBehind(anchors.get(h.id) ?? null, after.get(symbol) ?? []),
        last: q?.last ?? null,
        change: q?.change ?? null,
        volume: q?.volume ?? null,
        volume_avg: q?.volume_avg ?? null,
        industry: c?.industry ?? null,
        market_cap: c?.market_cap ?? null,
        watchlist: pinned.has(symbol),
      };
    }),
    run_id: source?.id ?? null,
    status: source?.status ?? null,
    error: typeof req.error === "string" && req.error.trim() ? req.error.trim() : null,
    errors: scanFaults(req.errors),
  };
}

async function namedCheck(ticker: string) {
  const view = await combinedNamed();
  const [tickerRun] = (
    await runs(
      "WHERE status = 'ok' AND request IS NOT NULL AND JSON_UNQUOTE(JSON_EXTRACT(request, '$.mode')) = 'ticker' ORDER BY id DESC",
      [],
    )
  ).filter((r) => stringList(r.request?.tickers).includes(ticker));
  const errors = scanFaults(tickerRun?.request?.errors);
  const result = view.get(ticker);
  if (!result) return { ticker, as_of: null, patterns: [], matches: [], errors };
  const hits = result.hits.filter((h) => h.ticker === ticker && patternOf(h));
  const times = new Map<number, string | null>();
  const runIds = [...new Set(hits.map((h) => h.run_id))];
  if (runIds.length) for (const r of await runs(`WHERE id IN (${marks(runIds.length)})`, runIds)) times.set(r.id, scannedAt(r));
  const anchors = hits.map(anchorDate);
  const known = anchors.filter((d): d is string => d != null).sort();
  const dates = known.length ? ((await datesAfter([ticker], known[0])).get(ticker) ?? []) : [];
  return {
    ticker,
    as_of: result.run.as_of,
    patterns: stringList(result.run.request?.patterns),
    errors,
    matches: hits.map((h, i) => ({
      pattern: patternOf(h),
      state: h.state ?? "",
      score: h.score,
      window_start: h.window_start,
      window_end: h.window_end,
      swings: h.swings ?? {},
      run_id: h.run_id,
      scanned_at: times.get(h.run_id) ?? null,
      sessions_behind: sessionsBehind(anchors[i], dates),
    })),
  };
}

function chartSpan(dates: string[], start: string, end: string): [string, string] {
  if (!dates.length) return [start, end];
  let startI = dates.findIndex((d) => d >= start);
  if (startI < 0) startI = 0;
  let endI = dates.length - 1;
  for (let i = dates.length - 1; i >= 0; i -= 1) {
    if (dates[i] <= end) {
      endI = i;
      break;
    }
  }
  return [dates[Math.max(0, startI - CHART_BEFORE)], dates[Math.min(dates.length - 1, endI + CHART_AFTER)]];
}

export function registerPatternRoutes(app: FastifyInstance, requireFlag: RequireFlag) {
  app.get("/api/pattern-catalog", async () => PATTERNS.map((id) => ({ id, label: PATTERN_LABELS[id] })));

  app.get("/api/patterns", async (request) => {
    const u = userOf(request);
    await requireFlag(u, "scans");
    const [rows] = await getPool().query<RowDataPacket[]>(
      "SELECT id, name, kind, schedule, enabled, spec FROM pattern_def WHERE user_id = ? ORDER BY id",
      [u.id],
    );
    return rows.map(patternOut);
  });

  app.post("/api/patterns", async (request) => {
    const u = userOf(request);
    await requireFlag(u, "scans");
    const f = patternFields((request.body ?? {}) as Json);
    const [res] = await getPool().query(
      "INSERT INTO pattern_def (user_id, name, kind, spec, schedule, enabled) VALUES (?, ?, ?, ?, 'daily', ?)",
      [u.id, f.name, f.kind, JSON.stringify(f.spec), f.enabled],
    );
    const row = await ownPattern(u.id, (res as { insertId: number }).insertId);
    await queueFirstRun(u.id, row);
    return patternOut(row);
  });

  app.put("/api/patterns/:id", async (request) => {
    const u = userOf(request);
    await requireFlag(u, "scans");
    const id = Number((request.params as { id: string }).id);
    const before = await ownPattern(u.id, id);
    const f = patternFields((request.body ?? {}) as Json);
    await getPool().query(
      "UPDATE pattern_def SET name = ?, kind = ?, spec = ?, schedule = 'daily', enabled = ? WHERE id = ? AND user_id = ?",
      [f.name, f.kind, JSON.stringify(f.spec), f.enabled, id, u.id],
    );
    const row = await ownPattern(u.id, id);
    if (JSON.stringify(json(before.spec)) !== JSON.stringify(f.spec) || (!before.enabled && f.enabled)) {
      await queueFirstRun(u.id, row);
    }
    return patternOut(row);
  });

  app.get("/api/patterns/:id/hits", async (request) => {
    const u = userOf(request);
    await requireFlag(u, "scans");
    const pattern = await ownPattern(u.id, Number((request.params as { id: string }).id));
    const rightEdge = optionalInt(queryOf(request).right_edge, "right_edge");
    const spec = json(pattern.spec) ?? {};
    const reference = String(spec.reference ?? "");
    const patternName = String(spec.pattern ?? "") || null;
    const [newest] = await runs("WHERE pattern_id = ? ORDER BY id DESC LIMIT 1", [pattern.id]);
    const [run] = await runs("WHERE pattern_id = ? AND status = 'ok' ORDER BY id DESC LIMIT 1", [pattern.id]);
    const base = {
      pattern_id: pattern.id,
      name: pattern.name,
      kind: pattern.kind,
      pattern: patternName,
      reference,
      run_id: newest?.id ?? null,
      status: newest?.status ?? null,
    };
    if (!run) return { ...base, as_of: null, reference_compared: null, hits: [] };
    let hits = (await hitsOfRuns([run.id])).sort((a, b) => b.score - a.score || a.ticker.localeCompare(b.ticker));
    if (rightEdge != null) {
      hits = await applyRightEdge(
        hits,
        rightEdge,
        pattern.kind === "lookalike" ? (h) => day(h.window_end) ?? run.as_of : anchorDate,
      );
    }
    const names = await symbolNames(hits.map((h) => h.ticker));
    return {
      ...base,
      as_of: run.as_of,
      reference_compared: Boolean(run.reference_compared),
      hits: hits.map((h) => ({
        ticker: h.ticker,
        name: names.get(h.ticker) ?? h.ticker,
        score: h.score,
        window_start: h.window_start,
        window_end: h.window_end,
        state: h.state,
        swings: h.swings,
        pattern: patternName,
      })),
    };
  });

  app.get("/api/named-scans", async (request) => {
    const u = userOf(request);
    await requireFlag(u, "scans");
    const q = queryOf(request);
    const state = (q.state ?? "").trim().toLowerCase();
    if (!["", "all", "forming", "confirmed"].includes(state)) throw httpError(400, "unknown state");
    return namedMarket(u.id, {
      pattern: q.pattern ?? "",
      ticker: q.ticker ?? "",
      state: state === "" ? "all" : state,
      rightEdge: optionalInt(q.right_edge, "right_edge"),
    });
  });

  app.get("/api/symbols/:ticker/named-patterns", async (request) => {
    await requireFlag(userOf(request), "symbols");
    return namedCheck(tickerParam(request));
  });

  app.post("/api/symbols/:ticker/named-patterns", async (request) => {
    await requireFlag(userOf(request), "symbols");
    const ticker = tickerParam(request);
    const patterns = chosenPatterns((request.body as Json | null)?.patterns);
    await scanNamedTicker(ticker, patterns);
    return namedCheck(ticker);
  });

  app.get("/api/pattern-lessons/:pattern", async (request) => {
    await requireFlag(userOf(request), "patterns");
    const pattern = String((request.params as { pattern: string }).pattern);
    if (!(PATTERNS as readonly string[]).includes(pattern)) throw httpError(404, "unknown pattern");
    const [rows] = await getPool().query<RowDataPacket[]>(
      `SELECT h.ticker, s.name, h.score, h.state, h.window_start, h.window_end, h.swings, h.volume_avg
       FROM pattern_history_hit h LEFT JOIN symbol s ON s.ticker = h.ticker
       WHERE h.pattern = ? AND h.is_picked = 1`,
      [pattern],
    );
    const order: Record<string, number> = { forming: 0, confirmed: 1 };
    rows.sort(
      (a, b) =>
        (order[a.state] ?? 2) - (order[b.state] ?? 2) ||
        String(a.ticker).localeCompare(String(b.ticker)) ||
        String(a.window_end).localeCompare(String(b.window_end)),
    );
    const examples = [];
    for (const r of rows) {
      const [dateRows] = await getPool().query<RowDataPacket[]>(
        "SELECT `date` FROM daily_bar WHERE ticker = ? ORDER BY `date`",
        [r.ticker],
      );
      const [chartFrom, chartTo] = chartSpan(
        dateRows.map((d) => String(d.date)),
        String(r.window_start),
        String(r.window_end),
      );
      examples.push({
        ticker: r.ticker,
        name: r.name ?? r.ticker,
        score: Number(r.score),
        state: r.state,
        window_start: String(r.window_start),
        window_end: String(r.window_end),
        swings: json(r.swings) ?? {},
        volume_avg: r.volume_avg == null ? null : Number(r.volume_avg),
        chart_from: chartFrom,
        chart_to: chartTo,
      });
    }
    const [[video]] = await getPool().query<RowDataPacket[]>(
      "SELECT video_id, title, channel FROM pattern_video WHERE pattern = ?",
      [pattern],
    );
    return { pattern, examples, video: video ? { video_id: video.video_id, title: video.title, channel: video.channel } : null };
  });
}
