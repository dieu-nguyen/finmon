import type { Bar } from "../api";
import { FIB_LEVELS, type Drawing, type DrawingTool, type Point } from "./drawings";
import { findIndicator, indicatorPlot, type IndicatorPlot, type IndicatorReadout, type PlotColors } from "./indicators";
import type { PatternMark, PatternPoint } from "./patternMarks";

export type ChartColors = PlotColors & {
  border: string;
  elev: string;
  text: string;
};

type MarkEndpoint = {
  yAxis?: number;
  xAxis?: string;
  coord?: [string, number];
  symbol?: string;
  lineStyle?: { color?: string; width?: number; type?: string };
  label?: { formatter?: string; color?: string; show?: boolean; position?: string };
};

type Mark = MarkEndpoint | [MarkEndpoint, MarkEndpoint];

type AreaCorner = { xAxis: string; yAxis: number };

export type DailySeries = {
  type: string;
  name?: string;
  yAxisIndex?: number;
  xAxisIndex?: number;
  data?: unknown;
  markLine?: { symbol?: string; silent?: boolean; data?: Mark[]; label?: { color?: string } };
  markPoint?: { itemStyle?: { color?: string }; label?: { color?: string; fontSize?: number }; data: unknown[] };
  markArea?: { silent?: boolean; itemStyle?: { color?: string; opacity?: number; borderColor?: string; borderWidth?: number }; data: [AreaCorner, AreaCorner][] };
  itemStyle?: unknown;
  showSymbol?: boolean;
  lineStyle?: unknown;
};

export type DailyAxis = {
  scale?: boolean;
  min?: number;
  max?: number;
  interval?: number;
  gridIndex?: number;
  splitNumber?: number;
  axisLabel?: unknown;
  splitLine?: unknown;
  axisLine?: unknown;
};

export type DailyOption = {
  backgroundColor: string;
  animation: boolean;
  tooltip: {
    show: boolean;
    trigger: string;
    position: [number, number];
    backgroundColor: string;
    textStyle: { color: string; fontFamily: string };
  };
  axisPointer: unknown;
  grid: { left: number; right: number; top: number; height: number }[];
  xAxis: unknown[];
  yAxis: DailyAxis[];
  dataZoom: {
    type: string;
    xAxisIndex: number[];
    bottom?: number;
    height?: number;
    borderColor?: string;
    fillerColor?: string;
    textStyle?: unknown;
    moveOnMouseMove?: boolean;
    startValue?: string;
    endValue?: string;
  }[];
  series: DailySeries[];
};

function place(series: Record<string, unknown>[], x: number, y: number): DailySeries[] {
  return series.map((item) => ({ ...item, xAxisIndex: x, yAxisIndex: y })) as DailySeries[];
}

const PRICE_PANE = 384;
const VOLUME_PANE = 88;
const OSC_PANE = 128;
const PANE_GAP = 10;
const PANE_TOP = 8;
const SLIDER_BAND = 28;

/** Price and volume stay this tall. Each separate indicator pane adds its own height. */
export function chartHeight(separateCount: number): number {
  return PANE_TOP + PRICE_PANE + PANE_GAP + separateCount * (OSC_PANE + PANE_GAP) + VOLUME_PANE + SLIDER_BAND;
}

function layoutPanes(count: number): { left: number; right: number; top: number; height: number }[] {
  const grids: { left: number; right: number; top: number; height: number }[] = [];
  let cursor = PANE_TOP;
  grids.push({ left: 60, right: 20, top: cursor, height: PRICE_PANE });
  cursor += PRICE_PANE + PANE_GAP;
  for (let i = 0; i < count; i += 1) {
    grids.push({ left: 60, right: 20, top: cursor, height: OSC_PANE });
    cursor += OSC_PANE + PANE_GAP;
  }
  grids.push({ left: 60, right: 20, top: cursor, height: VOLUME_PANE });
  return grids;
}

function categoryAxis(dates: string[], gridIndex: number, colors: ChartColors, showLabels: boolean) {
  return {
    type: "category",
    data: dates,
    gridIndex,
    axisLabel: showLabels ? { color: colors.faint } : { show: false },
    axisLine: { lineStyle: { color: colors.border } },
    splitLine: { show: false },
  };
}

const CHANNEL_FORWARD_SESSIONS = 10;
/** Empty categories kept in view to the right of the last real bar. */
export const FUTURE_RIGHT_OFFSET = 20;
/** Empty categories the axis keeps so the user can scroll past that default offset. */
export const FUTURE_SCROLL_BARS = 60;
const DAY_MS = 86400000;

function utcDay(iso: string): number {
  return Date.parse(`${iso}T00:00:00Z`);
}

function isoFromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function medianGapDays(dates: string[]): number {
  const gaps: number[] = [];
  for (let i = 1; i < dates.length; i += 1) {
    const gap = Math.round((utcDay(dates[i]) - utcDay(dates[i - 1])) / DAY_MS);
    if (gap > 0) gaps.push(gap);
  }
  if (gaps.length === 0) return 1;
  gaps.sort((a, b) => a - b);
  return gaps[Math.floor((gaps.length - 1) / 2)];
}

/** Next `count` bar slots after the last plotted date. Daily charts skip weekends. */
function appendSessions(dates: string[], count: number): string[] {
  if (dates.length === 0 || count <= 0) return dates.slice();
  const step = medianGapDays(dates);
  const daily = step <= 3;
  const out = dates.slice();
  let cursor = out[out.length - 1];
  let added = 0;
  let guard = 0;
  while (added < count && guard < count * 8) {
    guard += 1;
    cursor = isoFromUtc(utcDay(cursor) + (daily ? 1 : step) * DAY_MS);
    if (daily) {
      const weekday = new Date(`${cursor}T00:00:00Z`).getUTCDay();
      if (weekday === 0 || weekday === 6) continue;
    }
    out.push(cursor);
    added += 1;
  }
  return out;
}

/** First plotted candle on or after `date`. A date after the last bar stays put. A date before the window is dropped. */
function placeDate(date: string, bars: string[]): string | null {
  if (!date) return null;
  if (bars.length === 0) return date;
  const first = bars[0];
  const last = bars[bars.length - 1];
  if (date > last) return date;
  if (date < first) return null;
  if (bars.includes(date)) return date;
  for (const bar of bars) {
    if (bar >= date) return bar;
  }
  return null;
}

function placePoint(point: Point, bars: string[]): Point | null {
  const date = placeDate(point.date, bars);
  if (!date || !Number.isFinite(point.price)) return null;
  return { date, price: point.price };
}

/**
 * Both rails, continued at their own slope to the last bar and
 * `CHANNEL_FORWARD_SESSIONS` slots past it. `axis` already includes the empty
 * future categories, so the rail ends inside that space. A neckline of four
 * or more points is two rails. Returns null unless at least one rail lands on the axis.
 */
function projectChannel(
  dates: string[],
  neck: Point[],
  axis: string[],
): { segments: [Point, Point][] } | null {
  if (dates.length === 0 || neck.length < 4 || axis.length === 0) return null;
  const index = new Map(axis.map((date, i) => [date, i]));
  const endIndex = Math.min(axis.length - 1, dates.length - 1 + CHANNEL_FORWARD_SESSIONS);
  const endDate = axis[endIndex];
  const segments: [Point, Point][] = [];
  let extended = false;
  for (let i = 0; i + 1 < neck.length; i += 2) {
    const from = neck[i];
    const to = neck[i + 1];
    const i0 = index.get(from.date);
    const i1 = index.get(to.date);
    if (i0 == null || i1 == null || i0 === i1 || !Number.isFinite(from.price) || !Number.isFinite(to.price)) {
      segments.push([from, to]);
      continue;
    }
    const price = from.price + ((to.price - from.price) / (i1 - i0)) * (endIndex - i0);
    segments.push([from, { date: endDate, price }]);
    extended = true;
  }
  return extended ? { segments } : null;
}

/** Real bar dates plus empty future slots of the same aggregation. The window ends `FUTURE_RIGHT_OFFSET` slots after the last bar. */
function futureAxis(dates: string[]): { axis: string[]; endValue?: string } {
  if (dates.length === 0) return { axis: [] };
  const axis = appendSessions(dates, FUTURE_SCROLL_BARS);
  const endIndex = Math.min(axis.length - 1, dates.length - 1 + FUTURE_RIGHT_OFFSET);
  return { axis, endValue: axis[endIndex] };
}

/** Keep a drawing or mark date that falls after the last bar even when it is not one of the generated slots. */
function mergeFutureAnchors(axis: string[], realCount: number, extraDates: string[]): string[] {
  if (realCount <= 0 || extraDates.length === 0) return axis;
  const known = new Set(axis);
  const last = axis[realCount - 1];
  const extras = [...new Set(extraDates.filter((date) => date > last && !known.has(date)))].sort();
  if (extras.length === 0) return axis;
  const tail = [...axis.slice(realCount), ...extras].sort();
  return [...axis.slice(0, realCount), ...tail];
}

function futureAnchorDates(drawings: Drawing[], patternMark?: PatternMark | null): string[] {
  const dates: string[] = [];
  for (const drawing of drawings) {
    for (const point of drawing.points ?? []) {
      if (point?.date) dates.push(point.date);
    }
  }
  for (const point of patternMark?.points ?? []) {
    if (point?.date) dates.push(point.date);
  }
  for (const point of patternMark?.neckline ?? []) {
    if (point?.date) dates.push(point.date);
  }
  return dates;
}

function finiteNumbers(value: unknown, into: number[]) {
  if (typeof value === "number" && Number.isFinite(value)) {
    into.push(value);
    return;
  }
  if (!Array.isArray(value)) return;
  for (const item of value) finiteNumbers(item, into);
}

function coverPriceScale(axis: DailyAxis, dataPrices: number[], railPrices: number[]) {
  const rails = railPrices.filter((price) => Number.isFinite(price));
  const data = dataPrices.filter((price) => Number.isFinite(price));
  if (rails.length === 0 || data.length === 0) return;
  const dataLow = Math.min(...data);
  const dataHigh = Math.max(...data);
  const low = Math.min(dataLow, ...rails);
  const high = Math.max(dataHigh, ...rails);
  if (low >= dataLow && high <= dataHigh) return;
  const pad = (high - low) * 0.04 || 1;
  axis.min = low - pad;
  axis.max = high + pad;
}

const LINE_PAD = 3;

function barIndex(bars: Bar[], date: string): number {
  return bars.findIndex((bar) => bar.date === date);
}

const SHOULDER_BARS = 10;

function shoulderBefore(bars: Bar[], endExclusive: number, kind: "high" | "low"): number | null {
  const start = Math.max(0, endExclusive - SHOULDER_BARS);
  let found: number | null = null;
  for (let i = start; i < endExclusive; i += 1) {
    if (found == null || (kind === "high" ? bars[i].high >= bars[found].high : bars[i].low <= bars[found].low)) found = i;
  }
  return found;
}

function shoulderAfter(bars: Bar[], startExclusive: number, kind: "high" | "low"): number | null {
  const end = Math.min(bars.length, startExclusive + 1 + SHOULDER_BARS);
  let found: number | null = null;
  for (let i = startExclusive + 1; i < end; i += 1) {
    if (found == null || (kind === "high" ? bars[i].high > bars[found].high : bars[i].low < bars[found].low)) found = i;
  }
  return found;
}

const SWING_BAND = 0.03;

function nearPrice(price: number, anchor: number): boolean {
  const higher = Math.max(price, anchor);
  if (higher <= 0) return false;
  return Math.abs(price - anchor) / higher <= SWING_BAND;
}

/** Up to three highs, or lows, near the middle swing. A far shoulder is not one of them. */
function matchingSwings(bars: Bar[], from: number, to: number, kind: "high" | "low", mid: Point): Point[] {
  const found: Point[] = [];
  const start = Math.max(0, from);
  const end = Math.min(bars.length - 1, to);
  for (let i = start; i <= end; i += 1) {
    const price = kind === "high" ? bars[i].high : bars[i].low;
    if (!nearPrice(price, mid.price)) continue;
    let extreme = true;
    for (let j = Math.max(start, i - 2); j <= Math.min(end, i + 2); j += 1) {
      const other = kind === "high" ? bars[j].high : bars[j].low;
      if (j !== i && (kind === "high" ? other > price : other < price)) extreme = false;
    }
    if (extreme) found.push({ date: bars[i].date, price });
  }
  if (!found.some((point) => point.date === mid.date)) found.push(mid);
  found.sort((a, b) => a.date.localeCompare(b.date));
  if (found.length <= 3) return found;
  return found
    .slice()
    .sort((a, b) => Math.abs(a.price - mid.price) - Math.abs(b.price - mid.price))
    .slice(0, 3)
    .sort((a, b) => a.date.localeCompare(b.date));
}

function extremeBefore(bars: Bar[], endExclusive: number, kind: "high" | "low"): number | null {
  let found: number | null = null;
  for (let i = 0; i < endExclusive; i += 1) {
    if (found == null) {
      found = i;
      continue;
    }
    if (kind === "high" ? bars[i].high > bars[found].high : bars[i].low < bars[found].low) found = i;
  }
  return found;
}

function extendThrough(bars: Bar[], from: Point, to: Point): [Point, Point] {
  const i0 = barIndex(bars, from.date);
  const i1 = barIndex(bars, to.date);
  if (i0 < 0 || i1 < 0 || i0 === i1) return [from, to];
  const left = Math.max(0, Math.min(i0, i1) - LINE_PAD);
  const right = Math.min(bars.length - 1, Math.max(i0, i1) + LINE_PAD);
  const slope = (to.price - from.price) / (i1 - i0);
  return [
    { date: bars[left].date, price: from.price + slope * (left - i0) },
    { date: bars[right].date, price: from.price + slope * (right - i0) },
  ];
}

function rolePoint(points: PatternPoint[], placed: (Point | null)[], role: string, nth: number): Point | null {
  let seen = 0;
  for (let i = 0; i < points.length; i += 1) {
    if (points[i]?.role !== role) continue;
    if (seen === nth) return placed[i];
    seen += 1;
  }
  return null;
}

/** Extra lines for a double bottom or double top: the full W or M, the bottoms, the tops, and the trend into the pattern. */
function reversalLines(
  pattern: string | undefined,
  points: PatternPoint[],
  placed: (Point | null)[],
  bars: Bar[],
  colors: ChartColors,
): Mark[] {
  const bottom = pattern === "double_bottom";
  const top = pattern === "double_top";
  if (!bottom && !top) return [];
  const first = rolePoint(points, placed, bottom ? "low" : "high", 0);
  const mid = rolePoint(points, placed, bottom ? "peak" : "trough", 0);
  const second = rolePoint(points, placed, bottom ? "low" : "high", 1);
  if (!first || !mid || !second) return [];
  const firstIndex = barIndex(bars, first.date);
  const secondIndex = barIndex(bars, second.date);
  if (firstIndex < 0 || secondIndex < 0) return [];

  const lines: Mark[] = [];
  const leftIndex = shoulderBefore(bars, firstIndex, bottom ? "high" : "low");
  const rightIndex = shoulderAfter(bars, secondIndex, bottom ? "high" : "low");
  const left = leftIndex == null ? null : { date: bars[leftIndex].date, price: bottom ? bars[leftIndex].high : bars[leftIndex].low };
  const right = rightIndex == null ? null : { date: bars[rightIndex].date, price: bottom ? bars[rightIndex].high : bars[rightIndex].low };
  if (left) lines.push(priceSegment(left, first, colors.warn));
  if (right) lines.push(priceSegment(second, right, colors.warn));

  const [pairStart, pairEnd] = extendThrough(bars, first, second);
  lines.push(priceSegment(pairStart, pairEnd, bottom ? colors.down : colors.up));

  const rails = matchingSwings(bars, leftIndex ?? firstIndex, rightIndex ?? secondIndex, bottom ? "high" : "low", mid);
  if (rails.length >= 2) {
    const [railStart, railEnd] = extendThrough(bars, rails[0], rails[rails.length - 1]);
    lines.push(priceSegment(railStart, railEnd, colors.accent));
  } else if (rails.length === 1) {
    const only = rails[0];
    const [railStart, railEnd] = extendThrough(bars, only, { date: second.date, price: only.price });
    lines.push(priceSegment(railStart, railEnd, colors.accent));
  }

  const trendIndex = extremeBefore(bars, firstIndex, bottom ? "high" : "low");
  if (trendIndex != null && trendIndex !== leftIndex) {
    const trend = {
      date: bars[trendIndex].date,
      price: bottom ? bars[trendIndex].high : bars[trendIndex].low,
    };
    lines.push(priceSegment(trend, first, colors.faint, undefined, "dashed"));
  }
  return lines;
}

function priceSegment(from: Point, to: Point, color: string, label?: string, lineType?: string): [MarkEndpoint, MarkEndpoint] {
  return [
    {
      coord: [from.date, from.price],
      symbol: "none",
      lineStyle: { color, width: 1.5, ...(lineType ? { type: lineType } : {}) },
      ...(label ? { label: { formatter: label, position: "middle", color } } : {}),
    },
    { coord: [to.date, to.price], symbol: "none" },
  ];
}

export function buildDailyOption(input: {
  bars: Bar[];
  drawings: Drawing[];
  patternMark?: PatternMark | null;
  indicatorIds: string[];
  indicatorData: Record<string, unknown> | null;
  refPrice?: number | null;
  ceiling?: number | null;
  floor?: number | null;
  colors: ChartColors;
  tool?: DrawingTool;
}): { option: DailyOption; readouts: IndicatorReadout[]; readoutAt: (index: number | null) => IndicatorReadout[]; axisDates: string[]; height: number } {
  const { bars, drawings, colors } = input;
  const dates = bars.map((bar) => bar.date);
  const plots: IndicatorPlot[] = [];
  for (const id of input.indicatorIds) {
    const spec = findIndicator(id);
    if (!spec) continue;
    const payload = input.indicatorData?.[spec.apiName];
    const plot = indicatorPlot(spec, payload, colors);
    if (plot.series.length > 0) plots.push(plot);
  }
  const separates = plots.filter((plot) => plot.pane === "separate");
  const volumeIndex = 1 + separates.length;

  const markLineData: Mark[] = [];
  if (input.refPrice) markLineData.push({ yAxis: input.refPrice, lineStyle: { color: colors.faint }, label: { formatter: "ref" } });
  if (input.ceiling) markLineData.push({ yAxis: input.ceiling, lineStyle: { color: colors.up }, label: { formatter: "ceil" } });
  if (input.floor) markLineData.push({ yAxis: input.floor, lineStyle: { color: colors.down }, label: { formatter: "floor" } });
  const markPoint: {
    coord: [string, number];
    value: string;
    symbol: string;
    symbolSize: number;
    label?: { show: boolean };
    itemStyle?: { color?: string };
  }[] = [];
  const areas: [AreaCorner, AreaCorner][] = [];
  for (const drawing of drawings) {
    const points = drawing.points ?? [];
    const [start, end] = points;
    if (!start) continue;
    if (drawing.tool === "horizontal") {
      markLineData.push({ yAxis: start.price, lineStyle: { color: colors.accent, width: 1.5 }, label: { show: false } });
      continue;
    }
    if (drawing.tool === "pin" || drawing.tool === "text") {
      markPoint.push({
        coord: [start.date, start.price],
        value: drawing.tool === "text" ? "note" : "pin",
        symbol: "pin",
        symbolSize: 36,
      });
      continue;
    }
    if (drawing.tool !== "trend" && drawing.tool !== "rectangle" && drawing.tool !== "fib") continue;
    if (!end) {
      markPoint.push({ coord: [start.date, start.price], value: "", symbol: "circle", symbolSize: 8, label: { show: false } });
      continue;
    }
    if (drawing.tool === "trend") {
      markLineData.push(priceSegment(start, end, colors.accent));
      continue;
    }
    if (drawing.tool === "rectangle") {
      areas.push([
        { xAxis: start.date, yAxis: start.price },
        { xAxis: end.date, yAxis: end.price },
      ]);
      continue;
    }
    for (const level of FIB_LEVELS) {
      const price = start.price + (end.price - start.price) * level;
      markLineData.push(priceSegment({ date: start.date, price }, { date: end.date, price }, colors.accent, String(level)));
    }
  }
  const rawPoints = input.patternMark?.points ?? [];
  const rawNeck = input.patternMark?.neckline ?? [];
  const placedPoints = rawPoints.map((point) => placePoint(point, dates));
  const placedNeck = rawNeck.map((point) => placePoint(point, dates));
  const railNeck: Point[] = [];
  for (let i = 0; i + 1 < placedNeck.length; i += 2) {
    const from = placedNeck[i];
    const to = placedNeck[i + 1];
    if (from && to) railNeck.push(from, to);
  }
  const { axis: generatedAxis, endValue } = futureAxis(dates);
  const channel = projectChannel(dates, railNeck, generatedAxis);
  const railSegments = channel?.segments ?? [];
  const placedMark: PatternMark = {
    pattern: input.patternMark?.pattern,
    points: placedPoints.filter((point): point is Point => point != null).map((point) => {
      const role = rawPoints.find((item) => item.date === point.date && item.price === point.price)?.role;
      return { ...point, role };
    }),
    neckline: railNeck,
  };
  const plotDates = mergeFutureAnchors(generatedAxis, dates.length, futureAnchorDates(drawings, placedMark));
  for (let i = 0; i + 1 < placedPoints.length; i += 1) {
    const from = placedPoints[i];
    const to = placedPoints[i + 1];
    if (!from || !to || (from.date === to.date && from.price === to.price)) continue;
    markLineData.push(priceSegment(from, to, colors.warn));
  }
  markLineData.push(...reversalLines(input.patternMark?.pattern, rawPoints, placedPoints, bars, colors));
  if (channel) {
    for (const [from, to] of railSegments) {
      markLineData.push(priceSegment(from, to, colors.warn, undefined, "dashed"));
    }
  } else {
    for (let i = 0; i + 1 < railNeck.length; i += 2) {
      markLineData.push(priceSegment(railNeck[i], railNeck[i + 1], colors.warn, undefined, "dashed"));
    }
  }
  rawPoints.forEach((point, index) => {
    const placed = placedPoints[index];
    if (!placed) return;
    markPoint.push({
      coord: [placed.date, placed.price],
      value: point.role || "swing",
      symbol: "circle",
      symbolSize: 9,
      itemStyle: { color: colors.warn },
    });
  });

  const priceAxis: DailyAxis = {
    scale: true,
    gridIndex: 0,
    axisLabel: { color: colors.faint, fontFamily: "IBM Plex Mono, monospace" },
    splitLine: { lineStyle: { color: colors.border } },
    axisLine: { lineStyle: { color: colors.border } },
  };
  if (channel) {
    const dataPrices: number[] = [];
    for (const bar of bars) {
      dataPrices.push(bar.low, bar.high);
    }
    for (const plot of plots) {
      if (plot.pane !== "price") continue;
      for (const series of plot.series) finiteNumbers(series.data, dataPrices);
    }
    const railPrices = railSegments.flatMap(([from, to]) => [from.price, to.price]);
    coverPriceScale(priceAxis, dataPrices, railPrices);
  }
  const volumeAxis: DailyAxis = {
    scale: true,
    gridIndex: volumeIndex,
    splitNumber: 2,
    axisLabel: { color: colors.faint },
    splitLine: { lineStyle: { color: colors.border } },
  };
  const yAxis: DailyAxis[] = [priceAxis];
  separates.forEach((plot, index) => {
    yAxis.push({
      ...(plot.axis ?? { scale: true }),
      gridIndex: index + 1,
      axisLabel: { color: colors.faint, fontFamily: "IBM Plex Mono, monospace" },
      splitLine: { lineStyle: { color: colors.border } },
    });
  });
  yAxis.push(volumeAxis);

  const xAxis = [
    categoryAxis(plotDates, 0, colors, separates.length === 0),
    ...separates.map((_, index) => categoryAxis(plotDates, index + 1, colors, false)),
    categoryAxis(plotDates, volumeIndex, colors, separates.length > 0),
  ];
  const grid = layoutPanes(separates.length);
  const xIndexes = xAxis.map((_, index) => index);
  const zoomWindow = endValue ? { startValue: dates[0], endValue } : {};
  const priceLines = plots.filter((plot) => plot.pane === "price").flatMap((plot) => place(plot.series, 0, 0));
  const volumeLines = plots.filter((plot) => plot.pane === "volume").flatMap((plot) => place(plot.series, volumeIndex, volumeIndex));
  const separateLines = separates.flatMap((plot, index) => place(plot.series, index + 1, index + 1));
  const readoutAt = (index: number | null) => plots.flatMap((plot) => {
    const item = plot.readoutAt(index);
    return item ? [item] : [];
  });
  const readouts = readoutAt(null);

  const option: DailyOption = {
    backgroundColor: "transparent",
    animation: false,
    tooltip: {
      show: false,
      trigger: "axis",
      position: [0, 0],
      backgroundColor: colors.elev,
      textStyle: { color: colors.text, fontFamily: "IBM Plex Mono, monospace" },
    },
    axisPointer: { link: [{ xAxisIndex: "all" }] },
    grid,
    xAxis,
    yAxis,
    dataZoom: [
      { type: "inside", xAxisIndex: xIndexes, moveOnMouseMove: (input.tool ?? "pan") === "pan", ...zoomWindow },
      {
        type: "slider",
        xAxisIndex: xIndexes,
        bottom: 4,
        height: 18,
        borderColor: colors.border,
        fillerColor: "rgba(110,168,254,0.15)",
        textStyle: { color: colors.faint },
        ...zoomWindow,
      },
    ],
    series: [
      {
        type: "candlestick",
        data: bars.map((bar) => [bar.open, bar.close, bar.low, bar.high]),
        itemStyle: { color: colors.up, color0: colors.down, borderColor: colors.up, borderColor0: colors.down },
        markLine: { symbol: "none", silent: true, data: markLineData, label: { color: colors.faint } },
        markPoint: { itemStyle: { color: colors.accent }, label: { color: colors.text, fontSize: 11 }, data: markPoint },
        ...(areas.length
          ? {
              markArea: {
                silent: true,
                itemStyle: { color: colors.accent, opacity: 0.12, borderColor: colors.accent, borderWidth: 1 },
                data: areas,
              },
            }
          : {}),
      },
      ...priceLines,
      {
        type: "bar",
        xAxisIndex: volumeIndex,
        yAxisIndex: volumeIndex,
        data: bars.map((bar) => ({
          value: bar.volume,
          itemStyle: { color: bar.close >= bar.open ? "rgba(61,214,140,0.4)" : "rgba(248,113,113,0.4)" },
        })),
      },
      ...volumeLines,
      ...separateLines,
    ],
  };

  return { option, readouts, readoutAt, axisDates: plotDates, height: chartHeight(separates.length) };
}
