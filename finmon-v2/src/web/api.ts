const API = "";

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    ...init,
  });
  if (!res.ok) {
    let message = `${res.status}`;
    try {
      const body = (await res.json()) as { detail?: unknown };
      if (typeof body?.detail === "string") message = body.detail;
    } catch {
      /* keep status */
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export type SymbolRow = {
  ticker: string;
  name: string;
  board: string;
  type: string;
  listed: boolean;
  last: number | null;
  change: number | null;
  volume: number | null;
  industry?: string | null;
  market_cap?: number | null;
  watchlist: boolean;
};

export type SymbolPage = {
  items: SymbolRow[];
  total: number;
  limit: number;
  offset: number;
};

export type Bar = {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type MarketDay = {
  date: string;
  up: number;
  down: number;
  flat: number;
  value: number;
};

export type MarketIndustry = {
  name: string;
  volume: number;
};

export type MarketIndex = {
  close: number | null;
  change: number | null;
  change_pct: number | null;
  closes: number[];
};

export type MarketSummary = {
  sessions: number;
  as_of: string | null;
  index: MarketIndex;
  vn30: MarketIndex;
  days: MarketDay[];
  industry_sessions: number;
  industries: MarketIndustry[];
};

export type Health = {
  status: string;
  as_of: string | null;
  watermarks: { job: string; as_of: string | null; status: string }[];
  dnse_configured: boolean;
  telegram_configured: boolean;
};

export type Alert = {
  id: number;
  ticker: string;
  op: string;
  price: number;
  mode: string;
  enabled: boolean;
  last_fired_at: string | null;
};

export type CandleQuery = {
  from?: string;
  to?: string;
  months?: number;
  interval?: "day" | "week" | "month";
};

function withRange(path: string, range?: CandleQuery) {
  const params = new URLSearchParams();
  if (range?.from) params.set("from", range.from);
  if (range?.to) params.set("to", range.to);
  if (range?.months != null) params.set("months", String(range.months));
  if (range?.interval) params.set("interval", range.interval);
  const q = params.toString();
  return q ? `${path}?${q}` : path;
}

export type Pattern = {
  id: number;
  name: string;
  kind: string;
  schedule: string;
  enabled: boolean;
  spec: { reference?: string; min_score?: number; top_k?: number; pattern?: string };
};

export type ScanFault = {
  ticker: string;
  pattern: string;
  error: string;
};

export type ScanHit = {
  ticker: string;
  name: string;
  score: number;
  window_start: string;
  window_end: string;
  state?: string | null;
  swings?: { pattern?: string; points?: { role?: string; date: string; price: number }[]; neckline?: { date: string; price: number }[] } | null;
  pattern?: string | null;
  run_id?: number | null;
  scanned_at?: string | null;
  sessions_behind?: number | null;
  last?: number | null;
  change?: number | null;
  volume?: number | null;
  volume_avg?: number | null;
  industry?: string | null;
  market_cap?: number | null;
  watchlist?: boolean;
};

export type PatternHits = {
  pattern_id: number;
  name: string;
  kind?: string;
  pattern?: string | null;
  reference: string;
  as_of: string | null;
  reference_compared: boolean | null;
  run_id?: number | null;
  status?: string | null;
  hits: ScanHit[];
};

export type PatternInput = {
  name: string;
  kind?: "lookalike" | "named";
  reference?: string;
  min_score?: number;
  top_k?: number;
  pattern?: string;
  enabled: boolean;
};

export type NamedMatch = {
  pattern: string;
  state: string;
  score: number;
  window_start: string;
  window_end: string;
  swings: {
    pattern?: string;
    points?: { role?: string; date: string; price: number }[];
    neckline?: { date: string; price: number }[];
  };
  run_id?: number | null;
  scanned_at?: string | null;
  sessions_behind?: number | null;
};

export type NamedCheck = {
  ticker: string;
  as_of: string | null;
  patterns: string[];
  matches: NamedMatch[];
  errors?: ScanFault[];
};

export type PatternCatalogItem = { id: string; label: string };

export type PaperPosition = {
  ticker: string;
  name: string;
  quantity: number;
  avg_cost: number;
  last: number;
  market_value: number;
  unrealized_pnl: number;
  change_pct: number | null;
};

export type PaperFill = {
  id: number;
  ticker: string;
  side: string;
  quantity: number;
  price: number;
  realized_pnl: number;
  created_at: string;
};

export type PaperAccount = {
  starting_cash: number;
  cash: number;
  equity: number;
  market_value: number;
  realized_pnl: number;
  unrealized_pnl: number;
  total_pnl: number;
  positions: PaperPosition[];
  fills: PaperFill[];
};

export type PatternExample = {
  ticker: string;
  name: string;
  score: number;
  state: string;
  window_start: string;
  window_end: string;
  swings: {
    pattern?: string;
    points?: { role?: string; date: string; price: number }[];
    neckline?: { date: string; price: number }[];
    confirmed_on?: string;
  };
  volume_avg: number | null;
  chart_from: string;
  chart_to: string;
};

export type PatternLesson = {
  pattern: string;
  examples: PatternExample[];
  video: { video_id: string; title: string; channel: string } | null;
};

export type NamedScan = {
  as_of: string | null;
  patterns: string[];
  scope: "all" | "subset";
  tickers: string[];
  hits: ScanHit[];
  run_id?: number | null;
  status?: string | null;
  error?: string | null;
  errors?: ScanFault[];
};

export const api = {
  health: () => req<Health>("/api/health"),
  marketSummary: (init?: RequestInit) => req<MarketSummary>("/api/market/summary", init),
  symbols: (q = "", init?: RequestInit) => req<SymbolPage>(`/api/symbols${q}`, init),
  symbol: (ticker: string, init?: RequestInit) => req<SymbolRow>(`/api/symbols/${encodeURIComponent(ticker)}`, init),
  bars: (ticker: string, range?: CandleQuery, init?: RequestInit) => req<Bar[]>(withRange(`/api/symbols/${ticker}/bars`, range), init),
  indicators: (ticker: string, names: string, range?: CandleQuery, init?: RequestInit) => {
    const params = new URLSearchParams({ names });
    if (range?.from) params.set("from", range.from);
    if (range?.to) params.set("to", range.to);
    if (range?.months != null) params.set("months", String(range.months));
    if (range?.interval) params.set("interval", range.interval);
    return req<Record<string, unknown>>(`/api/symbols/${ticker}/indicators?${params.toString()}`, init);
  },
  pin: (ticker: string) => req<SymbolRow>(`/api/watchlist/${ticker}`, { method: "POST" }),
  unpin: (ticker: string) => req(`/api/watchlist/${ticker}`, { method: "DELETE" }),
  drawings: (ticker: string) => req<unknown[]>(`/api/symbols/${ticker}/drawings`),
  saveDrawings: (ticker: string, body: unknown) => req(`/api/symbols/${ticker}/drawings`, { method: "PUT", body: JSON.stringify(body) }),
  chartNotes: (ticker: string) => req<unknown[]>(`/api/symbols/${ticker}/chart-notes`),
  saveChartNotes: (ticker: string, body: unknown) => req(`/api/symbols/${ticker}/chart-notes`, { method: "PUT", body: JSON.stringify(body) }),
  pageNote: (ticker: string) => req<{ body: string }>(`/api/symbols/${ticker}/page-note`),
  savePageNote: (ticker: string, body: string) => req(`/api/symbols/${ticker}/page-note`, { method: "PUT", body: JSON.stringify({ body }) }),
  alerts: () => req<Alert[]>("/api/alerts"),
  createAlert: (body: Partial<Alert> & { ticker: string; op: string; price: number }) =>
    req<Alert>("/api/alerts", { method: "POST", body: JSON.stringify(body) }),
  deleteAlert: (id: number) => req(`/api/alerts/${id}`, { method: "DELETE" }),
  company: (ticker: string, init?: RequestInit) => req<Record<string, unknown>>(`/api/symbols/${ticker}/company`, init),
  companyProfile: (ticker: string, init?: RequestInit) =>
    req<Record<string, unknown>>(`/api/symbols/${ticker}/company/profile`, init),
  companyStatements: (ticker: string, init?: RequestInit) =>
    req<Record<string, unknown>>(`/api/symbols/${ticker}/company/statements`, init),
  patterns: () => req<Pattern[]>("/api/patterns"),
  patternHits: (id: number, query = "", init?: RequestInit) => req<PatternHits>(`/api/patterns/${id}/hits${query}`, init),
  scanLookalike: (id: number) => req<PatternHits>(`/api/patterns/${id}/scan`, { method: "POST" }),
  patternCatalog: (init?: RequestInit) => req<PatternCatalogItem[]>("/api/pattern-catalog", init),
  namedScan: (init?: RequestInit) => req<NamedScan>("/api/named-scans", init),
  namedMatchList: (query: string, init?: RequestInit) => req<NamedScan>(`/api/named-scans${query}`, init),
  runNamedScan: (body: { patterns: string[]; scope: "all" | "subset"; tickers?: string[] }) =>
    req<NamedScan>("/api/named-scans", { method: "POST", body: JSON.stringify(body) }),
  patternLesson: (pattern: string, init?: RequestInit) => req<PatternLesson>(`/api/pattern-lessons/${encodeURIComponent(pattern)}`, init),
  namedPatterns: (ticker: string, init?: RequestInit) =>
    req<NamedCheck>(`/api/symbols/${encodeURIComponent(ticker)}/named-patterns`, init),
  scanNamedPatterns: (ticker: string, patterns: string[]) =>
    req<NamedCheck>(`/api/symbols/${encodeURIComponent(ticker)}/named-patterns`, {
      method: "POST",
      body: JSON.stringify({ patterns }),
    }),
  savePattern: (body: PatternInput, id?: number) =>
    req<Pattern>(id ? `/api/patterns/${id}` : "/api/patterns", {
      method: id ? "PUT" : "POST",
      body: JSON.stringify(body),
    }),
  paper: (q = "", init?: RequestInit) => req<PaperAccount>(`/api/paper${q}`, init),
  paperOrder: (body: { side: "buy" | "sell"; ticker: string; quantity: number }) =>
    req<PaperAccount>("/api/paper/orders", { method: "POST", body: JSON.stringify(body) }),
  paperReset: () => req<PaperAccount>("/api/paper/reset", { method: "POST" }),
};
