const BASE = "https://iq.vietcap.com.vn/api/iq-insight-service/v1/company";
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

type StmtSection = "INCOME_STATEMENT" | "BALANCE_SHEET" | "CASH_FLOW";

export const STANDARD_INCOME_MAP: Record<string, { id: string; item: string; itemEn: string }> = {
  isa3: { id: "net_sales", item: "Doanh thu thuần", itemEn: "Net sales" },
  isa5: { id: "gross_profit", item: "Lợi nhuận gộp", itemEn: "Gross profit" },
  isa11: { id: "operating_profit_loss", item: "Lợi nhuận thuần từ HĐKD", itemEn: "Operating profit" },
  isa20: { id: "net_profit_loss_after_tax", item: "LN sau thuế", itemEn: "Net profit after tax" },
  isa23: { id: "eps_basic_vnd", item: "EPS cơ bản (VNĐ)", itemEn: "Basic EPS (VND)" },
};

export const STANDARD_BALANCE_MAP: Record<string, { id: string; item: string; itemEn: string }> = {
  bsa53: { id: "total_assets", item: "Tổng tài sản", itemEn: "Total assets" },
  bsa54: { id: "liabilities", item: "Nợ phải trả", itemEn: "Liabilities" },
  bsa78: { id: "owners_equity", item: "Vốn chủ sở hữu", itemEn: "Owners equity" },
};

export const STANDARD_CASHFLOW_MAP: Record<string, { id: string; item: string; itemEn: string }> = {
  cfa18: {
    id: "net_cash_inflows_outflows_from_operating_activities",
    item: "Lưu chuyển tiền từ HĐKD",
    itemEn: "Operating cash flow",
  },
  cfa19: {
    id: "purchases_of_fixed_assets_and_other_long_term_assets",
    item: "Mua TSCĐ",
    itemEn: "Capex",
  },
  cfa38: {
    id: "cash_and_cash_equivalents_at_the_end_of_period",
    item: "Tiền cuối kỳ",
    itemEn: "Ending cash",
  },
};

const RATIO_FIELDS: { src: string; id: string }[] = [
  { src: "pe", id: "pe_ratio" },
  { src: "pb", id: "pb_ratio" },
  { src: "roe", id: "roe" },
  { src: "roa", id: "roa" },
  { src: "afterTaxProfitMargin", id: "net_margin" },
  { src: "debtToEquity", id: "debt_to_equity" },
];

export type CompanyPayload = {
  ticker: string;
  profile: Record<string, unknown>[];
  statements: { income: Record<string, unknown>[]; balance: Record<string, unknown>[]; cashflow: Record<string, unknown>[] };
  ratios: Record<string, unknown>[];
  fetched_at?: string;
};

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export class VietcapClient {
  private lastFetch = 0;
  constructor(private readonly minSpacingMs = 250) {}

  private async fetchJson(path: string): Promise<unknown> {
    const gap = Date.now() - this.lastFetch;
    if (gap < this.minSpacingMs) await sleep(this.minSpacingMs - gap);
    this.lastFetch = Date.now();
    for (let attempt = 0; attempt < 4; attempt++) {
      const resp = await fetch(`${BASE}/${path}`, {
        headers: { "User-Agent": UA, Accept: "application/json" },
      });
      if (resp.status === 429) {
        await sleep(1000 * (attempt + 1));
        continue;
      }
      if (!resp.ok) throw new Error(`VietCap ${resp.status} ${path}`);
      return resp.json();
    }
    throw new Error(`VietCap rate limited ${path}`);
  }

  mapOverview(data: Record<string, unknown>, board?: string | null): Record<string, unknown> {
    let marketCap = data.marketCap;
    const listingDate = data.listingDate;
    return {
      organ_name: data.viOrganName ?? data.enOrganName,
      organ_short_name: data.viOrganShortName ?? data.enOrganShortName,
      sector: data.sector,
      listing_date: typeof listingDate === "string" ? listingDate.slice(0, 10) : listingDate,
      issue_share: data.issueShare,
      market_cap: marketCap,
      free_float_percentage: data.freeFloatPercentage,
      foreigner_percentage: data.foreignerPercentage,
      state_percentage: data.statePercentage,
      company_profile: data.profile ?? data.enProfile,
      com_group_code: board ?? data.comGroupCode,
      ticker: data.ticker,
    };
  }

  fillMarketCap(profile: Record<string, unknown>, ratios: Record<string, unknown>[]): Record<string, unknown> {
    const cap = profile.market_cap;
    if (cap != null && Number(cap) > 0) return profile;
    const sorted = [...ratios].sort((a, b) => String(b.year ?? "").localeCompare(String(a.year ?? "")));
    const hit = sorted.find((r) => r.marketCap != null && Number(r.marketCap) > 0);
    if (hit) return { ...profile, market_cap: hit.marketCap };
    return profile;
  }

  pivotStatement(
    years: Record<string, unknown>[],
    codeMap: Record<string, { id: string; item: string; itemEn: string }>,
  ): Record<string, unknown>[] {
    const rows = new Map<string, Record<string, unknown>>();
    for (const yr of years) {
      const yearKey = String(yr.yearReport ?? yr.year ?? "");
      if (!yearKey) continue;
      for (const [code, meta] of Object.entries(codeMap)) {
        if (!(code in yr)) continue;
        let row = rows.get(meta.id);
        if (!row) {
          row = { item_id: meta.id, item: meta.item, item_en: meta.itemEn };
          rows.set(meta.id, row);
        }
        row[yearKey] = yr[code];
      }
    }
    return [...rows.values()];
  }

  mapRatios(rows: unknown[]): Record<string, unknown>[] {
    if (!Array.isArray(rows)) return [];
    return rows.map((raw) => {
      const r = raw as Record<string, unknown>;
      const out: Record<string, unknown> = { year: String(r.yearReport ?? r.year ?? "") };
      if (r.marketCap != null) out.marketCap = r.marketCap;
      for (const { src, id } of RATIO_FIELDS) {
        if (r[src] != null) out[id] = r[src];
      }
      return out;
    });
  }

  async loadProfile(ticker: string, board?: string | null): Promise<Record<string, unknown>[]> {
    const body = (await this.fetchJson(ticker)) as { data?: Record<string, unknown> };
    const data = body.data ?? {};
    return [this.mapOverview(data, board)];
  }

  async loadStatements(ticker: string): Promise<CompanyPayload["statements"]> {
    const fetchSection = async (section: StmtSection, map: Record<string, { id: string; item: string; itemEn: string }>) => {
      const body = (await this.fetchJson(`${ticker}/financial-statement?section=${section}`)) as {
        data?: { years?: Record<string, unknown>[] };
      };
      const years = body.data?.years ?? [];
      return this.pivotStatement(years, map);
    };
    const [income, balance, cashflow] = await Promise.all([
      fetchSection("INCOME_STATEMENT", STANDARD_INCOME_MAP),
      fetchSection("BALANCE_SHEET", STANDARD_BALANCE_MAP),
      fetchSection("CASH_FLOW", STANDARD_CASHFLOW_MAP),
    ]);
    return { income, balance, cashflow };
  }

  async loadRatios(ticker: string): Promise<Record<string, unknown>[]> {
    const body = (await this.fetchJson(`${ticker}/statistics-financial?section=RATIO_YEAR`)) as { data?: unknown[] };
    return this.mapRatios(body.data ?? []);
  }

  async loadAll(ticker: string, board?: string | null): Promise<CompanyPayload> {
    const profile = await this.loadProfile(ticker, board);
    const [statements, ratios] = await Promise.all([this.loadStatements(ticker), this.loadRatios(ticker)]);
    const filled = this.fillMarketCap(profile[0] ?? {}, ratios);
    return {
      ticker: ticker.toUpperCase(),
      profile: [filled],
      statements,
      ratios,
      fetched_at: new Date().toISOString(),
    };
  }
}

/** Parse saved VietCap API JSON fixtures (wrapper with .data). */
export function parseFixtureOverview(wrapper: unknown): Record<string, unknown> {
  const client = new VietcapClient(0);
  const data = (wrapper as { data?: Record<string, unknown> }).data ?? {};
  return client.mapOverview(data);
}

export function parseFixtureStatement(
  wrapper: unknown,
  map: Record<string, { id: string; item: string; itemEn: string }>,
): Record<string, unknown>[] {
  const client = new VietcapClient(0);
  const years = (wrapper as { data?: { years?: Record<string, unknown>[] } }).data?.years ?? [];
  return client.pivotStatement(years, map);
}