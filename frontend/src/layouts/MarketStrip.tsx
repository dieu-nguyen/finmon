import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type MarketSummary } from "../api";

const TY = 1_000_000_000;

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

const SERIES_H = 36;
const AREA_W = 200;
const AREA_H = 52;
const AREA_FILLS = ["#3d8bfd", "#3dd68c", "#f5a524", "#e25c5c", "#a78bfa", "#2dd4bf", "#f472b6", "#94a3b8"];

export function industryRects(
  items: { name: string; volume: number }[],
  width: number,
  height: number,
): { name: string; volume: number; x: number; y: number; w: number; h: number }[] {
  const ranked = items.filter((item) => item.volume > 0);
  const total = ranked.reduce((sum, item) => sum + item.volume, 0);
  if (total <= 0) return [];
  const rows: { name: string; volume: number }[][] = [];
  if (ranked.length <= 3) {
    rows.push(ranked);
  } else {
    let used = 0;
    let cut = 1;
    for (let index = 0; index < ranked.length - 1; index += 1) {
      used += ranked[index].volume;
      cut = index + 1;
      if (used >= total / 2) break;
    }
    rows.push(ranked.slice(0, cut), ranked.slice(cut));
  }
  const rects: { name: string; volume: number; x: number; y: number; w: number; h: number }[] = [];
  let y = 0;
  for (const row of rows) {
    const rowVolume = row.reduce((sum, item) => sum + item.volume, 0);
    const rowHeight = (rowVolume / total) * height;
    let x = 0;
    for (const item of row) {
      const w = (item.volume / rowVolume) * width;
      rects.push({ name: item.name, volume: item.volume, x, y, w, h: rowHeight });
      x += w;
    }
    y += rowHeight;
  }
  return rects;
}

function formatShares(n: number): string {
  const abs = Math.abs(n);
  const digits = abs >= 100 ? 0 : abs >= 10 ? 1 : 2;
  const scaled = abs >= 1_000_000_000 ? n / 1_000_000_000 : abs >= 1_000_000 ? n / 1_000_000 : abs >= 1_000 ? n / 1_000 : n;
  const unit = abs >= 1_000_000_000 ? " tỷ" : abs >= 1_000_000 ? " tr" : abs >= 1_000 ? " n" : "";
  const formatted = new Intl.NumberFormat("vi-VN", { minimumFractionDigits: 0, maximumFractionDigits: digits }).format(scaled);
  return `${formatted}${unit}`;
}

function IndustryAreas({ items }: { items: { name: string; volume: number }[] }) {
  const rects = industryRects(items, AREA_W, AREA_H);
  if (rects.length === 0) return null;
  return (
    <svg
      className="strip-areas"
      data-testid="strip-industry-areas"
      viewBox={`0 0 ${AREA_W} ${AREA_H}`}
      width="100%"
      height={AREA_H}
      role="img"
      aria-label="Industry share of average volume"
    >
      {rects.map((rect, index) => {
        const label = rect.w >= 44 && rect.h >= 16;
        const room = Math.max(1, Math.floor((rect.w - 8) / 6));
        const text = rect.name.length > room ? `${rect.name.slice(0, room)}…` : rect.name;
        return (
          <g key={rect.name}>
            <rect
              x={rect.x + 0.5}
              y={rect.y + 0.5}
              width={Math.max(rect.w - 1, 0.4)}
              height={Math.max(rect.h - 1, 0.4)}
              fill={AREA_FILLS[index % AREA_FILLS.length]}
              rx="1"
            >
              <title>{`${rect.name} · ${formatShares(rect.volume)}`}</title>
            </rect>
            {label ? (
              <text x={rect.x + 4} y={rect.y + rect.h / 2 + 3} className="strip-area-label">
                {text}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

function seriesWidth(count: number): number {
  return Math.max(160, count * 8);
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
      const y = height - 3 - ((value - min) / span) * (height - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg className="strip-series" data-testid="strip-index-line" viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="none" aria-hidden="true">
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Bars({ values, signed, testId }: { values: number[]; signed: boolean; testId: string }) {
  if (values.length === 0) return null;
  const width = seriesWidth(values.length);
  const height = SERIES_H;
  const max = Math.max(...values.map((value) => Math.abs(value)), 1);
  const gap = values.length > 16 ? 1.25 : 2;
  const barWidth = (width - gap * (values.length - 1)) / values.length;
  const mid = height / 2;
  return (
    <svg className="strip-series" data-testid={testId} viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="none" aria-hidden="true">
      {values.map((value, index) => {
        const magnitude = (Math.abs(value) / max) * (signed ? mid - 2 : height - 4);
        const x = index * (barWidth + gap);
        const y = signed ? (value >= 0 ? mid - magnitude : mid) : height - 2 - magnitude;
        const color = !signed ? "var(--accent)" : value > 0 ? "var(--up)" : value < 0 ? "var(--down)" : "var(--text-faint)";
        return <rect key={index} x={x} y={y} width={Math.max(barWidth, 0.8)} height={Math.max(magnitude, value === 0 ? 1 : 0.6)} fill={color} />;
      })}
    </svg>
  );
}

function toneOf(change: number | null): "up" | "down" | "flat" {
  if (change == null || change === 0) return "flat";
  return change > 0 ? "up" : "down";
}

export function MarketStrip() {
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

  const change = summary?.index.change ?? null;
  const tone = toneOf(change);
  const latest = summary && summary.days.length > 0 ? summary.days[summary.days.length - 1] : null;
  const values = summary?.days.map((day) => day.value) ?? [];
  const valueMissing = summary != null && summary.days.length > 0 && values.every((value) => value === 0);
  const versus = valueMissing ? null : versusAverage(values);

  return (
    <div className="market-strip" data-testid="market-strip">
      {failed ? (
        <p className="strip-quiet">Summary unavailable</p>
      ) : (
        <>
          <Link to="/symbol/VNINDEX" className={`strip-cell ${tone}`} data-testid="strip-index">
            <span className="strip-kicker">VN-Index</span>
            <span className="strip-close">{summary?.index.close == null ? "—" : formatPoints(summary.index.close)}</span>
            <span className="strip-change">
              {change == null ? "—" : `${change > 0 ? "+" : ""}${formatPoints(change)}  ${summary?.index.change_pct == null ? "" : formatPercent(summary.index.change_pct)}`}
            </span>
            <Line values={summary?.index.closes ?? []} />
          </Link>
          <div className="strip-cell" data-testid="strip-breadth">
            <span className="strip-kicker">HOSE breadth</span>
            <span className="strip-close">
              {latest ? `${latest.up} up · ${latest.down} down · ${latest.flat} flat` : "—"}
            </span>
            <Bars values={summary?.days.map((day) => day.up - day.down) ?? []} signed testId="strip-breadth-bars" />
          </div>
          <div className="strip-cell" data-testid="strip-value">
            <span className="strip-kicker">HOSE value</span>
            {valueMissing ? (
              <span className="strip-missing">Turnover was not stored</span>
            ) : (
              <>
                <span className="strip-close">{latest ? formatTurnover(latest.value) : "—"}</span>
                {versus ? <span className={`strip-meta ${versus.tone}`}>{versus.text}</span> : null}
                <Bars values={values} signed={false} testId="strip-value-bars" />
              </>
            )}
          </div>
          <div className="strip-cell" data-testid="strip-industry">
            <span className="strip-kicker">Industry</span>
            {summary && summary.industries.length > 0 ? (
              <>
                <span className="strip-close">{summary.industries[0].name}</span>
                <span className="strip-meta">
                  {new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(
                    (summary.industries[0].volume / summary.industries.reduce((sum, item) => sum + item.volume, 0)) * 100,
                  )}
                  % · {summary.industry_sessions}-session avg
                </span>
                <IndustryAreas items={summary.industries} />
              </>
            ) : (
              <span className="strip-close">—</span>
            )}
          </div>
        </>
      )}
      <div className="strip-side">
        <span className="strip-asof">{summary?.as_of ? `session ${summary.as_of}` : "session —"}</span>
      </div>
    </div>
  );
}
