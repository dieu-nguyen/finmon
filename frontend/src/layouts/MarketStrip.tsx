import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type MarketIndex, type MarketSummary } from "../api";
import { sessionPhase } from "./session";

const TY = 1_000_000_000;
const SERIES_H = 22;

export function formatPoints(n: number): string {
  return new Intl.NumberFormat("vi-VN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}

/** `daily_bar.value` is the DNSE OHLC integer, stored with no price scale. tỷ đồng is that sum / 1e9. */
export function formatTurnover(dong: number): string {
  const ty = dong / TY;
  const abs = Math.abs(ty);
  const digits = abs >= 100 ? 0 : abs >= 10 ? 1 : 2;
  const formatted = new Intl.NumberFormat("vi-VN", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(ty);
  return `${formatted} tỷ`;
}

function formatPercent(n: number): string {
  const sign = n > 0 ? "+" : "";
  return `${sign}${new Intl.NumberFormat("vi-VN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)}%`;
}

function versusAverage(values: number[]): { text: string; tone: "up" | "down" | "flat" } | null {
  if (values.length === 0) return null;
  const latest = values[values.length - 1];
  const average = values.reduce((sum, value) => sum + value, 0) / values.length;
  if (average === 0) return null;
  const pct = ((latest - average) / average) * 100;
  if (Math.abs(pct) < 0.05) return { text: "at the average", tone: "flat" };
  const formatted = new Intl.NumberFormat("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Math.abs(pct));
  return pct > 0 ? { text: `${formatted}% above average`, tone: "up" } : { text: `${formatted}% below average`, tone: "down" };
}

function toneOf(change: number | null): "up" | "down" | "flat" {
  if (change == null || change === 0) return "flat";
  return change > 0 ? "up" : "down";
}

function seriesWidth(count: number): number {
  return Math.max(120, count * 6);
}

function Line({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const width = seriesWidth(values.length);
  const height = SERIES_H;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * (width - 4) + 2;
      const y = height - 2 - ((value - min) / span) * (height - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg className="tape-line" data-testid="strip-index-line" viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="none" aria-hidden="true">
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function moveText(quote: MarketIndex | undefined): string {
  if (quote?.change == null) return "—";
  const points = `${quote.change > 0 ? "+" : ""}${formatPoints(quote.change)}`;
  return quote.change_pct == null ? points : `${points}  ${formatPercent(quote.change_pct)}`;
}

function Quote({
  label,
  ticker,
  quote,
  spark,
  testId,
}: {
  label: string;
  ticker: string;
  quote: MarketIndex | undefined;
  spark?: boolean;
  testId: string;
}) {
  const tone = toneOf(quote?.change ?? null);
  return (
    <Link to={`/symbol/${ticker}`} className={`tape-quote ${tone}`} data-testid={testId}>
      <span className="strip-kicker">{label}</span>
      <span className="tape-figures">
        <span className="strip-close">{quote?.close == null ? "—" : formatPoints(quote.close)}</span>
        <span className="strip-change">{moveText(quote)}</span>
      </span>
      {spark ? <Line values={quote?.closes ?? []} /> : null}
    </Link>
  );
}

export function useMarketSummary(): { summary: MarketSummary | null; failed: boolean } {
  const [summary, setSummary] = useState<MarketSummary | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    let active = true;
    api
      .marketSummary({ signal: ctrl.signal })
      .then((body) => {
        if (!active) return;
        setSummary(body);
        setFailed(false);
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof Error && error.name === "AbortError") return;
        setFailed(true);
      });
    return () => {
      active = false;
      ctrl.abort();
    };
  }, []);

  return { summary, failed };
}

export function IndexTape({ summary }: { summary: MarketSummary | null }) {
  return (
    <div className="tape">
      <Quote label="VN-Index" ticker="VNINDEX" quote={summary?.index} spark testId="strip-index" />
      <Quote label="VN30" ticker="VN30" quote={summary?.vn30} testId="strip-vn30" />
    </div>
  );
}

export function SessionMark({ asOf, now = new Date() }: { asOf: string | null; now?: Date }) {
  const phase = sessionPhase(now);
  return (
    <div className="session-mark">
      <span className={`session-phase ${phase.toLowerCase()}`} data-testid="session-phase">
        {phase}
      </span>
      <span className="session-date" data-testid="session-date">
        {asOf ?? "—"}
      </span>
    </div>
  );
}

export function MarketStrip({ summary, failed }: { summary: MarketSummary | null; failed: boolean }) {
  const latest = summary && summary.days.length > 0 ? summary.days[summary.days.length - 1] : null;
  const values = summary?.days.map((day) => day.value) ?? [];
  const valueMissing = summary != null && summary.days.length > 0 && values.every((value) => value === 0);
  const versus = valueMissing ? null : versusAverage(values);
  const board = latest ? latest.up + latest.down + latest.flat : 0;
  const industries = summary?.industries ?? [];
  const industryTotal = industries.reduce((sum, item) => sum + item.volume, 0);
  const top = industries[0];

  return (
    <div className="market-strip" data-testid="market-strip">
      {failed ? (
        <p className="strip-quiet">Summary unavailable</p>
      ) : (
        <>
          <div className="strip-cell" data-testid="strip-breadth">
            <span className="strip-kicker">HOSE breadth</span>
            <span className="strip-close breadth-counts">
              {latest ? (
                <>
                  <span className="num-up">{latest.up} up</span>
                  <span className="num-down">{latest.down} down</span>
                </>
              ) : (
                "—"
              )}
            </span>
            {latest ? <span className="strip-meta">{latest.flat} flat</span> : null}
            {latest && board > 0 ? (
              <span className="strip-split" aria-hidden="true">
                <span className="up" style={{ width: `${(latest.up / board) * 100}%` }} />
                <span className="flat" style={{ width: `${(latest.flat / board) * 100}%` }} />
                <span className="down" style={{ width: `${(latest.down / board) * 100}%` }} />
              </span>
            ) : null}
          </div>
          <div className="strip-cell" data-testid="strip-value">
            <span className="strip-kicker">HOSE value</span>
            {valueMissing ? (
              <span className="strip-missing">Turnover was not stored</span>
            ) : (
              <>
                <span className="strip-close">{latest ? formatTurnover(latest.value) : "—"}</span>
                {versus ? <span className={`strip-meta ${versus.tone}`}>{versus.text}</span> : null}
              </>
            )}
          </div>
          <div className="strip-cell" data-testid="strip-industry">
            <span className="strip-kicker">Industry</span>
            {top && industryTotal > 0 ? (
              <>
                <span className="strip-close">{top.name}</span>
                <span className="strip-meta">
                  {new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format((top.volume / industryTotal) * 100)}% ·{" "}
                  {summary?.industry_sessions}-session avg
                </span>
              </>
            ) : (
              <span className="strip-close">—</span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
