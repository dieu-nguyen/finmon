import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type MarketIndex, type MarketSummary } from "../api";
import { sessionPhase } from "./session";

const SERIES_H = 22;

export function formatPoints(n: number): string {
  return new Intl.NumberFormat("vi-VN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}

function formatPercent(n: number): string {
  const sign = n > 0 ? "+" : "";
  return `${sign}${new Intl.NumberFormat("vi-VN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)}%`;
}

function toneOf(change: number | null): "up" | "down" | "flat" {
  if (change == null || change === 0) return "flat";
  return change > 0 ? "up" : "down";
}

function seriesWidth(count: number): number {
  return Math.max(120, count * 6);
}

function Line({ values, testId }: { values: number[]; testId: string }) {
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
    <svg className="tape-line" data-testid={testId} viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="none" aria-hidden="true">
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
  testId,
}: {
  label: string;
  ticker: string;
  quote: MarketIndex | undefined;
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
      <Line values={quote?.closes ?? []} testId={`${testId}-line`} />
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

export function IndexTape({ summary, failed }: { summary: MarketSummary | null; failed: boolean }) {
  const latest = summary && summary.days.length > 0 ? summary.days[summary.days.length - 1] : null;
  const board = latest ? latest.up + latest.down + latest.flat : 0;
  const industries = summary?.industries ?? [];
  const industryTotal = industries.reduce((sum, item) => sum + item.volume, 0);
  const top = industries[0];

  return (
    <div className="tape">
      {failed ? (
        <p className="strip-quiet">Summary unavailable</p>
      ) : (
        <>
          <Quote label="VN-Index" ticker="VNINDEX" quote={summary?.index} testId="strip-index" />
          <Quote label="VN30" ticker="VN30" quote={summary?.vn30} testId="strip-vn30" />
          <div className="tape-fact" data-testid="strip-breadth">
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
          <div className="tape-fact" data-testid="strip-industry">
            <span className="strip-kicker">Industry</span>
            {top && industryTotal > 0 ? (
              <>
                <span className="strip-close">{top.name}</span>
                <span className="strip-meta">
                  {new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format((top.volume / industryTotal) * 100)}% ·{" "}
                  {summary?.industry_sessions}-session avg
                </span>
                <span className="strip-split" data-testid="strip-industry-bar" aria-hidden="true">
                  <span className="share" style={{ width: `${(top.volume / industryTotal) * 100}%` }} />
                  <span className="rest" style={{ width: `${((industryTotal - top.volume) / industryTotal) * 100}%` }} />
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

export function SessionMark({ asOf, now = new Date() }: { asOf: string | null; now?: Date }) {
  const phase = sessionPhase(now);
  return (
    <div className="session-mark">
      <span className={`session-phase ${phase.toLowerCase()}`} data-testid="session-phase">
        <span className="session-dot" aria-hidden="true" />
        Market {phase}
      </span>
      <span className="session-date" data-testid="session-date">
        last stored bar until <span className="session-asof">{asOf ?? "—"}</span>
      </span>
    </div>
  );
}

