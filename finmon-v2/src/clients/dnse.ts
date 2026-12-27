import { createHmac, randomUUID } from "node:crypto";

export type Instrument = {
  ticker: string;
  name: string;
  board: string;
  type: string;
  listed: boolean;
};

export type OhlcvBar = {
  ticker: string;
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  value: number;
};

export type Quote = {
  ticker: string;
  last: number;
  ref: number | null;
  ceiling: number | null;
  floor: number | null;
  time: Date | null;
  board: string;
  volume: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
};

function rfc2822Now(): string {
  return new Date().toUTCString();
}

export function signHeaders(method: string, path: string, apiKey: string, apiSecret: string): Record<string, string> {
  const dateValue = rfc2822Now();
  const nonce = randomUUID().replace(/-/g, "");
  const signedHeaders = "(request-target) date";
  const sigString = [`(request-target): ${method.toLowerCase()} ${path}`, `date: ${dateValue}`, `nonce: ${nonce}`].join(
    "\n",
  );
  const rawSig = createHmac("sha256", apiSecret).update(sigString).digest();
  const sig = encodeURIComponent(Buffer.from(rawSig).toString("base64"));
  const sigHeader = `Signature keyId="${apiKey}",algorithm="hmac-sha256",headers="${signedHeaders}",signature="${sig}",nonce="${nonce}"`;
  return {
    "x-api-key": apiKey,
    date: dateValue,
    "X-Signature": sigHeader,
    Accept: "application/json",
    "User-Agent": "finmon-v2",
  };
}

function pick(d: Record<string, unknown>, ...keys: string[]): unknown {
  for (const k of keys) {
    if (d[k] != null) return d[k];
    const lk = k.toLowerCase();
    for (const [ek, ev] of Object.entries(d)) {
      if (ek.toLowerCase() === lk && ev != null) return ev;
    }
  }
  return undefined;
}

export function toDong(value: unknown, isIndex = false): number {
  if (value == null) return 0;
  const x = Number(value);
  if (isIndex) return Math.round(x * 100);
  if (x > 0 && Math.abs(x) < 10_000) return Math.round(x * 1000);
  return Math.round(x);
}

const WARRANT = /^C[A-Z]{3}\d{4}$/;

export function boardFrom(raw: Record<string, unknown>): string {
  const board = pick(raw, "board", "boardId", "board_id", "market", "marketId", "exchange");
  if (board == null) return "";
  const s = String(board).toUpperCase();
  if (s.includes("HOSE") || s === "HSX" || s === "STO") return "HOSE";
  if (s.includes("HNX") || s === "STX") return "HNX";
  if (s.includes("UPCOM") || s === "UPC") return "UPCOM";
  return s.slice(0, 16);
}

export function classifyType(raw: Record<string, unknown>): string {
  const blob = Object.values(raw)
    .map((v) => String(v))
    .join(" ")
    .toLowerCase();
  const name = String(pick(raw, "name", "organName", "symbolName", "fullName") ?? "").toLowerCase();
  const ticker = String(pick(raw, "symbol", "ticker", "code") ?? "").toUpperCase();
  const board = boardFrom(raw);
  if (blob.includes("etf") || blob.includes("chứng chỉ quỹ") || blob.includes("ccq")) return "etf";
  if (board === "DVX" || ticker.startsWith("41I") || ticker.startsWith("VN30F") || blob.includes("hđtl")) {
    return "futures";
  }
  if (blob.includes("chứng quyền") || (!name.trim() && WARRANT.test(ticker))) return "warrant";
  if (blob.includes("index") || blob.includes("chỉ số")) return "index";
  if (board === "HCX" || blob.includes("trái phiếu")) return "bond";
  return "stock";
}

export function parseInstruments(payload: unknown): Instrument[] {
  let items: unknown[] = [];
  if (Array.isArray(payload)) items = payload;
  else if (payload && typeof payload === "object") {
    const p = payload as Record<string, unknown>;
    items =
      (p.data as unknown[]) ??
      (p.instruments as unknown[]) ??
      (p.items as unknown[]) ??
      (Array.isArray(p.content) ? p.content : []);
  }
  const out: Instrument[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const ticker = pick(r, "symbol", "ticker", "code");
    if (!ticker) continue;
    const listed = pick(r, "listed", "isListed", "trading");
    out.push({
      ticker: String(ticker).toUpperCase(),
      name: String(pick(r, "name", "organName", "symbolName", "fullName") ?? ticker),
      board: boardFrom(r),
      type: classifyType(r),
      listed: listed == null ? true : Boolean(listed),
    });
  }
  return out;
}

function unixToDate(ts: unknown): string {
  if (ts == null) throw new Error("missing time");
  if (typeof ts === "string" && ts.includes("-")) return ts.slice(0, 10);
  let n = Number(ts);
  if (n > 1e12) n /= 1000;
  return new Date(n * 1000).toISOString().slice(0, 10);
}

function looksTv(payload: unknown): payload is Record<string, unknown> {
  return Boolean(payload && typeof payload === "object" && ("t" in payload || "open" in payload));
}

export function parseOhlc(payload: unknown, ticker: string, isIndex = false): OhlcvBar[] {
  let p = payload;
  if (p && typeof p === "object" && "data" in p && !looksTv(p)) {
    p = (p as Record<string, unknown>).data;
  }
  const bars: OhlcvBar[] = [];
  if (looksTv(p)) {
    const t = (p.t as unknown[]) ?? (p.time as unknown[]) ?? [];
    const o = (p.o as unknown[]) ?? (p.open as unknown[]) ?? [];
    const h = (p.h as unknown[]) ?? (p.high as unknown[]) ?? [];
    const l = (p.l as unknown[]) ?? (p.low as unknown[]) ?? [];
    const c = (p.c as unknown[]) ?? (p.close as unknown[]) ?? [];
    const v = (p.v as unknown[]) ?? (p.volume as unknown[]) ?? [];
    const va = (p.value as unknown[]) ?? [];
    for (let i = 0; i < t.length; i++) {
      bars.push({
        ticker,
        date: unixToDate(t[i]),
        open: toDong(o[i], isIndex),
        high: toDong(h[i], isIndex),
        low: toDong(l[i], isIndex),
        close: toDong(c[i], isIndex),
        volume: Math.trunc(Number(v[i] ?? 0)),
        value: Math.trunc(Number(va[i] ?? 0)),
      });
    }
    return bars;
  }
  const rows = Array.isArray(p) ? p : [];
  for (const raw of rows) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    bars.push({
      ticker,
      date: unixToDate(pick(r, "date", "time", "t", "tradingDate")),
      open: toDong(pick(r, "open", "o"), isIndex),
      high: toDong(pick(r, "high", "h"), isIndex),
      low: toDong(pick(r, "low", "l"), isIndex),
      close: toDong(pick(r, "close", "c"), isIndex),
      volume: Math.trunc(Number(pick(r, "volume", "v") ?? 0)),
      value: Math.trunc(Number(pick(r, "value") ?? 0)),
    });
  }
  return bars;
}

function preferMainBoard(rows: unknown[]): Record<string, unknown> | null {
  const dicts = rows.filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object"));
  const g1 = dicts.find((r) => String(r.boardId ?? "").toUpperCase() === "G1");
  return g1 ?? dicts[0] ?? null;
}

function tradeTime(value: unknown): Date | null {
  if (value == null || value === "") return null;
  const text = String(value).trim();
  const d = new Date(text);
  return Number.isNaN(d.getTime()) ? null : d;
}

function tradeVolume(raw: Record<string, unknown>): number | null {
  const traded = pick(raw, "totalVolumeTraded");
  if (traded == null) return null;
  return Math.trunc(Number(traded) * 10);
}

export function parseQuote(payload: unknown, ticker: string, isIndex = false): Quote {
  let raw: Record<string, unknown> = {};
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const p = payload as Record<string, unknown>;
    if (Array.isArray(p.trades) && p.trades.length) {
      raw = preferMainBoard(p.trades) ?? {};
    } else {
      for (const key of ["data", "quotes", "quote"]) {
        const inner = p[key];
        if (Array.isArray(inner) && inner.length) {
          raw = preferMainBoard(inner) ?? {};
          break;
        }
        if (inner && typeof inner === "object") {
          raw = inner as Record<string, unknown>;
          break;
        }
      }
      if (!Object.keys(raw).length) raw = p;
    }
  } else if (Array.isArray(payload) && payload.length) {
    raw = preferMainBoard(payload) ?? {};
  }
  const last = pick(raw, "last", "lastPrice", "matchPrice", "price", "close", "closePrice");
  const opt = (v: unknown) => (v == null ? null : toDong(v, isIndex));
  return {
    ticker,
    last: toDong(last ?? 0, isIndex),
    ref: opt(pick(raw, "ref", "reference", "refPrice", "basicPrice")),
    ceiling: opt(pick(raw, "ceiling", "ceilingPrice")),
    floor: opt(pick(raw, "floor", "floorPrice")),
    time: tradeTime(pick(raw, "time")),
    board: boardFrom(raw),
    volume: tradeVolume(raw),
    open: opt(pick(raw, "openPrice", "open")),
    high: opt(pick(raw, "highestPrice", "high")),
    low: opt(pick(raw, "lowestPrice", "low")),
  };
}

export class DnseClient {
  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly apiSecret: string,
  ) {}

  configured(): boolean {
    return Boolean(this.apiKey && this.apiSecret);
  }

  private async request(method: string, path: string, params?: Record<string, string | number>): Promise<Response> {
    const url = new URL(path, this.baseUrl.replace(/\/$/, ""));
    if (params) {
      for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
    }
    const pathWithQuery = url.pathname + (url.search || "");
    let headers = signHeaders(method, pathWithQuery, this.apiKey, this.apiSecret);
    for (let attempt = 0; attempt < 4; attempt++) {
      const resp = await fetch(url, { method, headers });
      if (resp.status !== 429) {
        if (!resp.ok) throw new Error(`DNSE ${resp.status} ${path}`);
        return resp;
      }
      await new Promise((r) => setTimeout(r, Math.min(30_000, 1000 * (attempt + 1))));
      headers = signHeaders(method, pathWithQuery, this.apiKey, this.apiSecret);
    }
    throw new Error("DNSE rate limited");
  }

  async listInstruments(): Promise<Instrument[]> {
    const items: Instrument[] = [];
    for (let page = 1; page <= 50; page++) {
      const resp = await this.request("GET", "/instruments", { limit: 500, page });
      const batch = parseInstruments(await resp.json());
      if (!batch.length) break;
      items.push(...batch);
      if (batch.length < 500) break;
    }
    return items;
  }

  async ohlc(
    symbol: string,
    fromTs: number,
    toTs: number,
    marketType = "stock",
    resolution = "1D",
  ): Promise<OhlcvBar[]> {
    const resp = await this.request("GET", "/price/ohlc", {
      symbol,
      type: marketType,
      resolution,
      from: fromTs,
      to: toTs,
    });
    return parseOhlc(await resp.json(), symbol, marketType === "index");
  }

  async latestQuote(symbol: string, boardId?: string | null): Promise<Quote> {
    const params: Record<string, string> | undefined =
      boardId && !["HOSE", "HNX", "UPCOM", "HSX", "STO", "STX", "UPX", "DVX", "HCX"].includes(boardId.toUpperCase())
        ? { boardId }
        : undefined;
    const resp = await this.request("GET", `/price/${symbol}/trades/latest`, params);
    const trade = parseQuote(await resp.json(), symbol);
    return {
      ...trade,
      ticker: symbol,
      board: trade.board || boardId || "",
    };
  }
}