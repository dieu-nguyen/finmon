import { describe, expect, it } from "vitest";
import type { Bar } from "../api";
import { buildDailyOption, FUTURE_SCROLL_BARS } from "./dailyOption";
import type { PatternMark } from "./patternMarks";
import { filterIndicators, INDICATORS, indicatorQuery, toggleIndicator } from "./indicators";

const colors = {
  up: "#004e2d",
  down: "#ba1a1a",
  border: "#c9c4d7",
  faint: "#797586",
  elev: "#ffffff",
  text: "#1a1c1c",
  accent: "#5b3fd4",
  warn: "#8a5a00",
};

const bars: Bar[] = [
  { date: "2026-01-02", open: 10, high: 12, low: 9, close: 11, volume: 100 },
  { date: "2026-01-03", open: 11, high: 13, low: 10, close: 12, volume: 120 },
];

function optionFor(
  indicatorIds: string[],
  indicatorData: Record<string, unknown> | null,
  extra?: { refPrice?: number; patternMark?: PatternMark | null },
) {
  return buildDailyOption({
    bars,
    drawings: [{ tool: "horizontal", points: [{ date: "2026-01-02", price: 11 }] }],
    patternMark: extra?.patternMark,
    indicatorIds,
    indicatorData,
    refPrice: extra?.refPrice ?? null,
    ceiling: null,
    floor: null,
    colors,
  });
}

function seriesOf(option: ReturnType<typeof buildDailyOption>) {
  return option.option.series;
}

describe("indicator catalog", () => {
  it("lists one extendable definition for each chart indicator", () => {
    expect(INDICATORS.map((item) => [item.label, item.apiName])).toEqual([
      ["SMA (20)", "sma:20"],
      ["EMA (20)", "ema:20"],
      ["Bollinger (20, 2)", "bollinger:20"],
      ["Volume MA (20)", "volume_ma:20"],
      ["RSI (14)", "rsi:14"],
      ["MACD (12, 26, 9)", "macd"],
      ["ATR (14)", "atr:14"],
    ]);
  });

  it("toggles a set of ids and refuses a sixth", () => {
    const five = ["sma", "ema", "bollinger", "volume_ma", "rsi"];
    expect(toggleIndicator(["sma"], "rsi")).toEqual(["sma", "rsi"]);
    expect(toggleIndicator(["sma", "rsi"], "sma")).toEqual(["rsi"]);
    expect(toggleIndicator(five, "macd")).toBe(five);
    expect(toggleIndicator(five, "rsi")).toEqual(["sma", "ema", "bollinger", "volume_ma"]);
    expect(indicatorQuery(["sma", "rsi"])).toBe("sma:20,rsi:14");
    expect(indicatorQuery([])).toBe("");
  });

  it("filters by name and abbreviation and shows the full list when the query is empty", () => {
    expect(filterIndicators("").map((item) => item.id)).toEqual(INDICATORS.map((item) => item.id));
    expect(filterIndicators("   ").map((item) => item.id)).toEqual(INDICATORS.map((item) => item.id));
    expect(filterIndicators("rsi").map((item) => item.id)).toEqual(["rsi"]);
    expect(filterIndicators("RSI").map((item) => item.id)).toEqual(["rsi"]);
    expect(filterIndicators("bb").map((item) => item.id)).toEqual(["bollinger"]);
  });
});

describe("indicator drawing", () => {
  it("keeps the price pane fixed and grows the chart for each separate pane", () => {
    const price = optionFor(["sma"], { "sma:20": [null, 11.5] });
    const one = optionFor(["rsi"], { "rsi:14": [30, 70] });
    const two = optionFor(["rsi", "macd"], {
      "rsi:14": [40, 60],
      macd: { macd: [1, 2], signal: [0.5, 1.5], hist: [0.5, -0.5] },
    });
    expect(price.option.grid[0]?.height).toBe(one.option.grid[0]?.height);
    expect(two.option.grid[0]?.height).toBe(price.option.grid[0]?.height);
    expect(one.height).toBeGreaterThan(price.height);
    expect(two.height).toBeGreaterThan(one.height);
    expect(two.height - one.height).toBe(one.height - price.height);
  });

  it("draws SMA on the price pane and keeps candles, volume, and price levels", () => {
    const view = optionFor(["sma"], { "sma:20": [null, 11.5] }, { refPrice: 10 });
    const series = seriesOf(view);
    const candle = series.find((item) => item.type === "candlestick");
    const line = series.find((item) => item.name === "SMA (20)");
    const volume = series.find((item) => item.type === "bar");
    expect(view.option.grid).toHaveLength(2);
    expect(line).toMatchObject({ type: "line", yAxisIndex: 0, xAxisIndex: 0, data: [null, 11.5] });
    expect(candle?.yAxisIndex ?? 0).toBe(0);
    expect(candle?.markLine?.data?.some((item) => !Array.isArray(item) && item.label?.formatter === "ref")).toBe(true);
    expect(candle?.markLine?.data?.some((item) => !Array.isArray(item) && item.yAxis === 11)).toBe(true);
    expect(volume).toMatchObject({ yAxisIndex: 1, xAxisIndex: 1 });
    expect(view.option.dataZoom[0].xAxisIndex).toEqual([0, 1]);
    expect(view.readouts.map((item) => item.label)).toEqual(["SMA (20)"]);
    expect((line?.lineStyle as { color?: string } | undefined)?.color).toBe("#5b3fd4");
  });

  it("draws SMA and EMA on the price pane in different colors", () => {
    const view = optionFor(["sma", "ema"], { "sma:20": [10, 11], "ema:20": [9, 10] });
    const sma = seriesOf(view).find((item) => item.name === "SMA (20)");
    const ema = seriesOf(view).find((item) => item.name === "EMA (20)");
    expect(view.option.grid).toHaveLength(2);
    expect(sma).toMatchObject({ yAxisIndex: 0 });
    expect(ema).toMatchObject({ yAxisIndex: 0 });
    expect((sma?.lineStyle as { color?: string } | undefined)?.color).toBe("#5b3fd4");
    expect((ema?.lineStyle as { color?: string } | undefined)?.color).toBe("#8a5a00");
  });

  it("draws SMA and RSI together without putting RSI on the price scale", () => {
    const view = optionFor(["sma", "rsi"], { "sma:20": [10, 11], "rsi:14": [30, 70] }, { refPrice: 10 });
    const series = seriesOf(view);
    expect(view.option.grid).toHaveLength(3);
    expect(series.find((item) => item.name === "SMA (20)")).toMatchObject({ yAxisIndex: 0 });
    expect(series.find((item) => item.name === "RSI (14)")).toMatchObject({ yAxisIndex: 1, data: [30, 70] });
    expect(series.find((item) => item.type === "candlestick")?.yAxisIndex ?? 0).toBe(0);
    expect(series.find((item) => item.type === "bar")).toMatchObject({ yAxisIndex: 2 });
    expect(view.option.yAxis[1]).toMatchObject({ min: 0, max: 100 });
    expect(view.option.yAxis[0]?.min).toBeUndefined();
  });

  it("draws Bollinger mid, upper, and lower on the price pane", () => {
    const view = optionFor(["bollinger"], {
      "bollinger:20": {
        mid: [10, 11],
        upper: [12, 13],
        lower: [8, 9],
      },
    });
    const lines = seriesOf(view).filter((item) => item.type === "line");
    expect(view.option.grid).toHaveLength(2);
    expect(lines.map((item) => item.name)).toEqual(["Mid", "Upper", "Lower"]);
    expect(lines.every((item) => item.yAxisIndex === 0)).toBe(true);
  });

  it("draws Volume MA on the volume pane", () => {
    const view = optionFor(["volume_ma"], { "volume_ma:20": [80, 90] });
    const line = seriesOf(view).find((item) => item.name === "Volume MA (20)");
    const volume = seriesOf(view).find((item) => item.type === "bar");
    expect(view.option.grid).toHaveLength(2);
    expect(line).toMatchObject({ yAxisIndex: 1, xAxisIndex: 1, data: [80, 90] });
    expect(volume?.yAxisIndex).toBe(1);
  });

  it("puts RSI on its own 0–100 pane so it does not share the price scale", () => {
    const view = optionFor(["rsi"], { "rsi:14": [30, 70] }, { refPrice: 10 });
    const series = seriesOf(view);
    const candle = series.find((item) => item.type === "candlestick");
    const rsi = series.find((item) => item.name === "RSI (14)");
    const volume = series.find((item) => item.type === "bar");
    expect(view.option.grid).toHaveLength(3);
    expect(rsi).toMatchObject({ type: "line", yAxisIndex: 1, xAxisIndex: 1, data: [30, 70] });
    expect(candle?.yAxisIndex ?? 0).toBe(0);
    expect(volume).toMatchObject({ yAxisIndex: 2, xAxisIndex: 2 });
    expect(view.option.yAxis[1]).toMatchObject({ min: 0, max: 100, scale: false, gridIndex: 1 });
    expect(view.option.yAxis[0]?.min).toBeUndefined();
    expect(candle?.markLine?.data?.some((item) => !Array.isArray(item) && item.yAxis === 30)).toBe(false);
    expect(view.option.dataZoom[0].xAxisIndex).toEqual([0, 1, 2]);
    expect(view.readouts.map((item) => item.label)).toEqual(["RSI (14)"]);
  });

  it("stacks RSI and MACD on separate panes", () => {
    const view = optionFor(["rsi", "macd"], {
      "rsi:14": [40, 60],
      macd: { macd: [1, 2], signal: [0.5, 1.5], hist: [0.5, -0.5] },
    });
    const series = seriesOf(view);
    expect(view.option.grid).toHaveLength(4);
    expect(series.find((item) => item.name === "RSI (14)")).toMatchObject({ yAxisIndex: 1 });
    expect(series.find((item) => item.name === "MACD")).toMatchObject({ yAxisIndex: 2 });
    expect(series.find((item) => item.name === "Histogram")).toMatchObject({ yAxisIndex: 2 });
    expect(series.find((item) => item.type === "candlestick")?.yAxisIndex ?? 0).toBe(0);
    expect(view.option.yAxis[1]).toMatchObject({ min: 0, max: 100 });
    expect(view.option.yAxis[2]?.min).toBeUndefined();
    expect(view.option.yAxis[0]?.min).toBeUndefined();
    expect(series.find((item) => item.type === "bar" && !item.name)).toMatchObject({ yAxisIndex: 3 });
  });

  it("draws MACD, signal, and histogram on a separate pane", () => {
    const view = optionFor(["macd"], {
      macd: {
        macd: [1, 2],
        signal: [0.5, 1.5],
        hist: [0.5, -0.5],
      },
    });
    const names = seriesOf(view).map((item) => item.name).filter(Boolean);
    const histogram = seriesOf(view).find((item) => item.name === "Histogram");
    expect(view.option.grid).toHaveLength(3);
    expect(names).toEqual(expect.arrayContaining(["MACD", "Signal", "Histogram"]));
    expect(histogram).toMatchObject({ type: "bar", yAxisIndex: 1 });
    expect(seriesOf(view).find((item) => item.type === "candlestick")?.yAxisIndex ?? 0).toBe(0);
    expect(seriesOf(view).filter((item) => item.name === "MACD" || item.name === "Signal").every((item) => item.yAxisIndex === 1)).toBe(true);
    expect(view.option.yAxis[1]?.min).toBeUndefined();
    expect(view.option.yAxis[1]?.max).toBeUndefined();
    expect(view.option.yAxis[1]?.scale).toBe(true);
  });

  it("draws ATR on its own pane", () => {
    const view = optionFor(["atr"], { "atr:14": [1.2, 1.4] });
    const atr = seriesOf(view).find((item) => item.name === "ATR (14)");
    expect(view.option.grid).toHaveLength(3);
    expect(atr).toMatchObject({ type: "line", yAxisIndex: 1, data: [1.2, 1.4] });
    expect(view.option.yAxis[1]?.scale).toBe(true);
    expect(view.option.yAxis[1]?.min).toBeUndefined();
    expect(seriesOf(view).find((item) => item.type === "bar")?.yAxisIndex).toBe(2);
  });

  it("anchors a pattern to date and price on the candle pane and leaves a user line when the pattern is gone", () => {
    const patternMark: PatternMark = {
      points: [
        { date: "2026-01-02", price: 9, role: "low" },
        { date: "2026-01-03", price: 13, role: "peak" },
      ],
      neckline: [
        { date: "2026-01-02", price: 12 },
        { date: "2026-01-03", price: 12 },
      ],
    };
    const marked = optionFor(["rsi"], { "rsi:14": [30, 70] }, { patternMark });
    const candle = seriesOf(marked).find((item) => item.type === "candlestick");
    const rsi = seriesOf(marked).find((item) => item.name === "RSI (14)");
    expect(candle?.yAxisIndex ?? 0).toBe(0);
    expect(rsi?.yAxisIndex).not.toBe(0);
    expect(marked.option.dataZoom.every((zoom) => zoom.xAxisIndex.includes(0))).toBe(true);
    expect(candle?.markPoint?.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ coord: ["2026-01-02", 9], value: "low" }),
        expect.objectContaining({ coord: ["2026-01-03", 13], value: "peak" }),
      ]),
    );
    expect(candle?.markLine?.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ yAxis: 11 }),
        [
          expect.objectContaining({ coord: ["2026-01-02", 12] }),
          expect.objectContaining({ coord: ["2026-01-03", 12] }),
        ],
      ]),
    );

    const twoLines: PatternMark = {
      points: [{ date: "2026-01-02", price: 9, role: "high" }],
      neckline: [
        { date: "2026-01-02", price: 12 },
        { date: "2026-01-04", price: 12 },
        { date: "2026-01-02", price: 8 },
        { date: "2026-01-04", price: 10 },
      ],
    };
    const bounded = optionFor([], {}, { patternMark: twoLines });
    const boundedCandle = seriesOf(bounded).find((item) => item.type === "candlestick");
    expect(boundedCandle?.markLine?.data).toEqual(
      expect.arrayContaining([
        [
          expect.objectContaining({ coord: ["2026-01-02", 12] }),
          expect.objectContaining({ coord: ["2026-01-04", 12] }),
        ],
        [
          expect.objectContaining({ coord: ["2026-01-02", 8] }),
          expect.objectContaining({ coord: ["2026-01-04", 10] }),
        ],
      ]),
    );

    const cleared = optionFor(["rsi"], { "rsi:14": [30, 70] }, { patternMark: null });
    const bare = seriesOf(cleared).find((item) => item.type === "candlestick");
    expect(bare?.markPoint?.data).toEqual([]);
    expect(bare?.markLine?.data).toEqual([expect.objectContaining({ yAxis: 11 })]);
  });

  it("extends both channel rails past the last bar and keeps the upper rail on the price scale", () => {
    const channelBars: Bar[] = [
      { date: "2026-10-05", open: 10, high: 11, low: 8, close: 10, volume: 1 },
      { date: "2026-10-06", open: 10, high: 12, low: 9, close: 11, volume: 1 },
      { date: "2026-10-07", open: 11, high: 12, low: 9, close: 11, volume: 1 },
    ];
    const patternMark: PatternMark = {
      pattern: "ascending_channel",
      points: [
        { date: "2026-10-05", price: 10, role: "high" },
        { date: "2026-10-06", price: 12, role: "high" },
        { date: "2026-10-05", price: 8, role: "low" },
        { date: "2026-10-07", price: 9, role: "low" },
      ],
      neckline: [
        { date: "2026-10-05", price: 10 },
        { date: "2026-10-06", price: 12 },
        { date: "2026-10-05", price: 8 },
        { date: "2026-10-07", price: 9 },
      ],
    };
    const view = buildDailyOption({
      bars: channelBars,
      drawings: [],
      patternMark,
      indicatorIds: [],
      indicatorData: null,
      colors,
    });
    const candle = seriesOf(view).find((item) => item.type === "candlestick");
    const dates = (view.option.xAxis[0] as { data: string[] }).data;
    expect(dates).toHaveLength(channelBars.length + FUTURE_SCROLL_BARS);
    expect(dates).toContain("2026-10-21");
    const visibleEnd = view.option.dataZoom[0].endValue;
    expect(dates.indexOf("2026-10-21")).toBeLessThanOrEqual(dates.indexOf(String(visibleEnd)));
    expect(candle?.markPoint?.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ coord: ["2026-10-05", 10], value: "high" }),
        expect.objectContaining({ coord: ["2026-10-06", 12], value: "high" }),
        expect.objectContaining({ coord: ["2026-10-05", 8], value: "low" }),
        expect.objectContaining({ coord: ["2026-10-07", 9], value: "low" }),
      ]),
    );
    expect(candle?.markLine?.data).toEqual(
      expect.arrayContaining([
        [
          expect.objectContaining({ coord: ["2026-10-05", 10], lineStyle: expect.objectContaining({ type: "dashed" }) }),
          expect.objectContaining({ coord: ["2026-10-21", 34] }),
        ],
        [
          expect.objectContaining({ coord: ["2026-10-05", 8] }),
          expect.objectContaining({ coord: ["2026-10-21", 14] }),
        ],
      ]),
    );
    expect(view.option.yAxis[0]?.max).toBeGreaterThan(34);
    expect(view.option.yAxis[0]?.min).toBeLessThan(8);

    const descending = buildDailyOption({
      bars: channelBars,
      drawings: [],
      patternMark: { ...patternMark, pattern: "descending_channel" },
      indicatorIds: [],
      indicatorData: null,
      colors,
    });
    const descendingDates = (descending.option.xAxis[0] as { data: string[] }).data;
    expect(descendingDates).toContain("2026-10-21");
    expect(descendingDates.at(-1)).not.toBe("2026-10-21");
    const descendingCandle = seriesOf(descending).find((item) => item.type === "candlestick");
    expect(descendingCandle?.markLine?.data).toEqual(
      expect.arrayContaining([
        [
          expect.objectContaining({ coord: ["2026-10-05", 10] }),
          expect.objectContaining({ coord: ["2026-10-21", 34] }),
        ],
        [
          expect.objectContaining({ coord: ["2026-10-05", 8] }),
          expect.objectContaining({ coord: ["2026-10-21", 14] }),
        ],
      ]),
    );

    const flag = buildDailyOption({
      bars: channelBars,
      drawings: [],
      patternMark: { ...patternMark, pattern: "bull_flag" },
      indicatorIds: [],
      indicatorData: null,
      colors,
    });
    const flagDates = (flag.option.xAxis[0] as { data: string[] }).data;
    expect(flagDates.slice(0, channelBars.length)).toEqual(channelBars.map((bar) => bar.date));
    expect(flagDates).toHaveLength(channelBars.length + FUTURE_SCROLL_BARS);
    expect(flag.option.yAxis[0]?.max).toBeGreaterThan(34);
    expect(flag.option.yAxis[0]?.min).toBeLessThan(8);
    const flagCandle = seriesOf(flag).find((item) => item.type === "candlestick");
    expect(flagCandle?.markLine?.data).toEqual(
      expect.arrayContaining([
        [
          expect.objectContaining({ coord: ["2026-10-05", 10], lineStyle: expect.objectContaining({ type: "dashed" }) }),
          expect.objectContaining({ coord: ["2026-10-21", 34] }),
        ],
        [
          expect.objectContaining({ coord: ["2026-10-05", 8] }),
          expect.objectContaining({ coord: ["2026-10-21", 14] }),
        ],
      ]),
    );
  });

  it("snaps a pattern onto the candle that contains the session and draws the swing line", () => {
    const weekBars: Bar[] = [
      { date: "2026-01-02", open: 10, high: 12, low: 8, close: 11, volume: 1 },
      { date: "2026-01-09", open: 11, high: 14, low: 9, close: 12, volume: 1 },
    ];
    const view = buildDailyOption({
      bars: weekBars,
      drawings: [],
      patternMark: {
        pattern: "double_bottom",
        points: [
          { date: "2025-12-20", price: 7, role: "low" },
          { date: "2026-01-02", price: 9, role: "low" },
          { date: "2026-01-06", price: 13, role: "peak" },
        ],
        neckline: [
          { date: "2026-01-05", price: 12 },
          { date: "2026-01-09", price: 12 },
        ],
      },
      indicatorIds: [],
      indicatorData: null,
      colors,
    });
    const candle = seriesOf(view).find((item) => item.type === "candlestick");
    const marked = JSON.stringify(candle?.markPoint?.data ?? []);
    expect(marked).not.toContain("2025-12-20");
    expect(marked).toContain("2026-01-02");
    expect(marked).toContain("2026-01-09");
    expect(candle?.markLine?.data).toEqual(
      expect.arrayContaining([
        [
          expect.objectContaining({ coord: ["2026-01-02", 9] }),
          expect.objectContaining({ coord: ["2026-01-09", 13] }),
        ],
        [
          expect.objectContaining({ coord: ["2026-01-09", 12] }),
          expect.objectContaining({ coord: ["2026-01-09", 12] }),
        ],
      ]),
    );
  });

  it("draws the W, the two bottoms, the tops, and the trend into a double bottom", () => {
    const patternBars: Bar[] = [
      { date: "2026-01-20", open: 20, high: 21, low: 19, close: 20, volume: 1 },
      { date: "2026-01-21", open: 15, high: 15, low: 14, close: 15, volume: 1 },
      { date: "2026-01-22", open: 15, high: 15, low: 14, close: 15, volume: 1 },
      { date: "2026-01-23", open: 15, high: 15, low: 14, close: 15, volume: 1 },
      { date: "2026-01-26", open: 15, high: 15, low: 14, close: 15, volume: 1 },
      { date: "2026-01-27", open: 15, high: 15, low: 14, close: 15, volume: 1 },
      { date: "2026-01-28", open: 15, high: 15, low: 14, close: 15, volume: 1 },
      { date: "2026-01-29", open: 15, high: 15, low: 14, close: 15, volume: 1 },
      { date: "2026-01-30", open: 15, high: 15, low: 14, close: 15, volume: 1 },
      { date: "2026-02-02", open: 16, high: 16.2, low: 15, close: 16, volume: 1 },
      { date: "2026-02-03", open: 15, high: 15, low: 14, close: 15, volume: 1 },
      { date: "2026-02-04", open: 15, high: 16, low: 13, close: 14, volume: 1 },
      { date: "2026-02-05", open: 14, high: 15, low: 12, close: 12, volume: 1 },
      { date: "2026-02-06", open: 12, high: 13, low: 10, close: 11, volume: 1 },
      { date: "2026-02-09", open: 11, high: 14, low: 11, close: 13, volume: 1 },
      { date: "2026-02-10", open: 13, high: 16, low: 13, close: 15, volume: 1 },
      { date: "2026-02-11", open: 15, high: 15, low: 12, close: 13, volume: 1 },
      { date: "2026-02-12", open: 13, high: 13, low: 10, close: 11, volume: 1 },
      { date: "2026-02-13", open: 11, high: 14, low: 11, close: 13, volume: 1 },
      { date: "2026-02-16", open: 13, high: 15.8, low: 12, close: 14, volume: 1 },
    ];
    const view = buildDailyOption({
      bars: patternBars,
      drawings: [],
      patternMark: {
        pattern: "double_bottom",
        points: [
          { date: "2026-02-06", price: 10, role: "low" },
          { date: "2026-02-10", price: 16, role: "peak" },
          { date: "2026-02-12", price: 10, role: "low" },
        ],
        neckline: [
          { date: "2026-02-10", price: 16 },
          { date: "2026-02-12", price: 16 },
        ],
      },
      indicatorIds: [],
      indicatorData: null,
      colors,
    });
    const candle = seriesOf(view).find((item) => item.type === "candlestick");
    expect(candle?.markLine?.data).toEqual(
      expect.arrayContaining([
        [
          expect.objectContaining({ coord: ["2026-02-02", 16.2] }),
          expect.objectContaining({ coord: ["2026-02-06", 10] }),
        ],
        [
          expect.objectContaining({ coord: ["2026-02-03", 10] }),
          expect.objectContaining({ coord: ["2026-02-16", 10] }),
        ],
        [
          expect.objectContaining({ coord: ["2026-01-20", 21], lineStyle: expect.objectContaining({ type: "dashed" }) }),
          expect.objectContaining({ coord: ["2026-02-06", 10] }),
        ],
        [
          expect.objectContaining({ coord: ["2026-01-28", expect.any(Number)] }),
          expect.objectContaining({ coord: ["2026-02-16", expect.any(Number)] }),
        ],
      ]),
    );
  });

  it("draws candles and volume only when nothing is selected", () => {
    const view = optionFor([], { "sma:20": [1, 2], "rsi:14": [30, 70] });
    const series = seriesOf(view);
    expect(view.option.grid).toHaveLength(2);
    expect(series.map((item) => item.type)).toEqual(["candlestick", "bar"]);
    expect(view.option.yAxis.some((axis) => axis.min === 0 && axis.max === 100)).toBe(false);
    expect(view.readouts).toEqual([]);
  });
});
