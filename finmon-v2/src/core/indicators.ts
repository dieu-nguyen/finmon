export type NullableSeries = (number | null)[];

export function sma(values: number[], period: number): NullableSeries {
  const out: NullableSeries = Array.from({ length: values.length }, () => null);
  if (period <= 0) return out;
  let acc = 0;
  for (let i = 0; i < values.length; i += 1) {
    acc += values[i];
    if (i >= period) acc -= values[i - period];
    if (i >= period - 1) out[i] = acc / period;
  }
  return out;
}

export function ema(values: number[], period: number): NullableSeries {
  const out: NullableSeries = Array.from({ length: values.length }, () => null);
  if (period <= 0 || values.length === 0) return out;
  const k = 2 / (period + 1);
  let prev = 0;
  let hasPrev = false;
  let acc = 0;
  for (let i = 0; i < values.length; i += 1) {
    const v = values[i];
    if (i < period - 1) {
      acc += v;
      continue;
    }
    if (i === period - 1) {
      acc += v;
      prev = acc / period;
      hasPrev = true;
      out[i] = prev;
      continue;
    }
    if (!hasPrev) continue;
    prev = v * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function rsi(values: number[], period = 14): NullableSeries {
  const out: NullableSeries = Array.from({ length: values.length }, () => null);
  if (period <= 0 || values.length < period + 1) return out;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i += 1) {
    const delta = values[i] - values[i - 1];
    if (delta >= 0) gains += delta;
    else losses -= delta;
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  for (let i = period + 1; i < values.length; i += 1) {
    const delta = values[i] - values[i - 1];
    const gain = Math.max(delta, 0);
    const loss = Math.max(-delta, 0);
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

export type MacdBands = {
  macd: NullableSeries;
  signal: NullableSeries;
  hist: NullableSeries;
};

export function macd(values: number[], fast = 12, slow = 26, signal = 9): MacdBands {
  const fastEma = ema(values, fast);
  const slowEma = ema(values, slow);
  const line: NullableSeries = Array.from({ length: values.length }, () => null);
  for (let i = 0; i < values.length; i += 1) {
    const f = fastEma[i];
    const s = slowEma[i];
    if (f != null && s != null) line[i] = f - s;
  }
  const compact = line.filter((x): x is number => x != null);
  const sigCompact = ema(compact, signal);
  const signalLine: NullableSeries = Array.from({ length: values.length }, () => null);
  const hist: NullableSeries = Array.from({ length: values.length }, () => null);
  let si = 0;
  for (let i = 0; i < line.length; i += 1) {
    const lv = line[i];
    if (lv == null) continue;
    const sv = sigCompact[si];
    si += 1;
    signalLine[i] = sv;
    if (sv != null) hist[i] = lv - sv;
  }
  return { macd: line, signal: signalLine, hist };
}

export type BollingerBands = {
  mid: NullableSeries;
  upper: NullableSeries;
  lower: NullableSeries;
};

export function bollinger(values: number[], period = 20, nStd = 2): BollingerBands {
  const mid = sma(values, period);
  const upper: NullableSeries = Array.from({ length: values.length }, () => null);
  const lower: NullableSeries = Array.from({ length: values.length }, () => null);
  for (let i = 0; i < mid.length; i += 1) {
    const m = mid[i];
    if (m == null) continue;
    const window = values.slice(i - period + 1, i + 1);
    const mean = m;
    const variance = window.reduce((sum, x) => sum + (x - mean) ** 2, 0) / period;
    const std = Math.sqrt(variance);
    upper[i] = mean + nStd * std;
    lower[i] = mean - nStd * std;
  }
  return { mid, upper, lower };
}

export function atr(highs: number[], lows: number[], closes: number[], period = 14): NullableSeries {
  const n = closes.length;
  const out: NullableSeries = Array.from({ length: n }, () => null);
  if (n === 0) return out;
  const trs: number[] = [];
  for (let i = 0; i < n; i += 1) {
    if (i === 0) trs.push(highs[i] - lows[i]);
    else {
      trs.push(Math.max(highs[i] - lows[i], Math.abs(highs[i] - closes[i - 1]), Math.abs(lows[i] - closes[i - 1])));
    }
  }
  let acc = 0;
  let prev = 0;
  for (let i = 0; i < trs.length; i += 1) {
    const tr = trs[i];
    if (i < period) {
      acc += tr;
      if (i === period - 1) {
        prev = acc / period;
        out[i] = prev;
      }
      continue;
    }
    prev = (prev * (period - 1) + tr) / period;
    out[i] = prev;
  }
  return out;
}

export function volumeMa(volumes: number[], period = 20): NullableSeries {
  return sma(volumes, period);
}