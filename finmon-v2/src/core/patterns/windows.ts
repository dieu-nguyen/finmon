/** OHLC window for pattern scans (ISO calendar dates, one bar per session). */
export type Window = {
  closes: number[];
  window_start: string;
  window_end: string;
  highs: number[];
  lows: number[];
  dates: string[];
};