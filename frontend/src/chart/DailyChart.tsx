import type { ECharts } from "echarts";
import ReactECharts from "echarts-for-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Bar } from "../api";
import { IconButton, Select, formatDong } from "../design-system";
import { ToolGlyph } from "../design-system/icons";
import { buildDailyOption, type ChartColors } from "./dailyOption";
import { barIndexFromPixel, drawingsAfterClick, type Drawing, type DrawingTool } from "./drawings";
import type { PatternMark } from "./patternMarks";
import { BAR_OPTIONS, DEFAULT_BAR_SIZE, DEFAULT_RANGE_MONTHS, RANGE_OPTIONS, type BarSize } from "./chartWindow";
import { DEFAULT_INDICATOR_IDS } from "./indicators";
import { IndicatorPicker } from "./IndicatorPicker";

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#e6edf3";
}

type DrawState = {
  tool: DrawingTool;
  drawings: Drawing[];
  bars: Bar[];
  axisDates: string[];
  onDrawings: (d: Drawing[]) => void;
  onHover: (index: number | null) => void;
};

const boundCharts = new WeakSet<object>();

function bindDrawingClicks(chart: ECharts, stateRef: { current: DrawState }) {
  if (boundCharts.has(chart)) return;
  boundCharts.add(chart);
  chart.getZr().on("click", (event) => {
    const { offsetX, offsetY } = event as { offsetX?: number; offsetY?: number };
    if (offsetX == null || offsetY == null) return;
    const { tool, drawings, axisDates, onDrawings } = stateRef.current;
    if (tool === "pan") return;
    const pixel: [number, number] = [offsetX, offsetY];
    if (!chart.containPixel({ gridIndex: 0 }, pixel)) return;
    let raw: unknown = null;
    try {
      raw = chart.convertFromPixel({ xAxisIndex: 0, yAxisIndex: 0 }, pixel);
    } catch {
      raw = null;
    }
    const next = drawingsAfterClick(
      drawings,
      tool,
      axisDates.map((date) => ({ date })),
      raw,
    );
    if (next !== null) onDrawings(next);
  });
  const onMove = (event: { offsetX?: number; offsetY?: number }) => {
    const { offsetX, offsetY } = event;
    if (offsetX == null || offsetY == null) return;
    const pixel: [number, number] = [offsetX, offsetY];
    if (!chart.containPixel("grid", pixel)) {
      stateRef.current.onHover(null);
      return;
    }
    let raw: unknown = null;
    try {
      raw = chart.convertFromPixel({ xAxisIndex: 0, yAxisIndex: 0 }, pixel);
    } catch {
      raw = null;
    }
    stateRef.current.onHover(barIndexFromPixel(stateRef.current.bars.length, raw));
  };
  chart.getZr().on("mousemove", onMove);
  chart.getZr().on("globalout", () => stateRef.current.onHover(null));
}

export function DailyChart({
  ticker,
  bars,
  indicatorIds = DEFAULT_INDICATOR_IDS,
  indicatorData = null,
  onIndicator,
  drawings,
  patternMark = null,
  tool,
  onTool,
  onDrawings,
  rangeMonths = DEFAULT_RANGE_MONTHS,
  barSize = DEFAULT_BAR_SIZE,
  onRangeMonths,
  onBarSize,
  refPrice,
  ceiling,
  floor,
}: {
  ticker: string;
  bars: Bar[];
  indicatorIds?: string[];
  indicatorData?: Record<string, unknown> | null;
  onIndicator: (ids: string[]) => void;
  drawings: Drawing[];
  patternMark?: PatternMark | null;
  tool: DrawingTool;
  onTool: (t: DrawingTool) => void;
  onDrawings: (d: Drawing[]) => void;
  rangeMonths?: number;
  barSize?: BarSize;
  onRangeMonths?: (months: number) => void;
  onBarSize?: (size: BarSize) => void;
  refPrice?: number | null;
  ceiling?: number | null;
  floor?: number | null;
}) {
  const view = useMemo(() => {
    const colors: ChartColors = {
      up: cssVar("--up"),
      down: cssVar("--down"),
      border: cssVar("--border"),
      faint: cssVar("--text-faint"),
      elev: cssVar("--bg-elev"),
      text: cssVar("--text"),
      accent: cssVar("--accent"),
      warn: cssVar("--warn"),
    };
    return buildDailyOption({ bars, drawings, patternMark, indicatorIds, indicatorData, refPrice, ceiling, floor, colors, tool });
  }, [bars, drawings, patternMark, indicatorIds, indicatorData, refPrice, ceiling, floor, tool]);

  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const stateRef = useRef<DrawState>({ tool, drawings, bars, axisDates: view.axisDates, onDrawings, onHover: setHoverIndex });
  stateRef.current = { tool, drawings, bars, axisDates: view.axisDates, onDrawings, onHover: setHoverIndex };
  useEffect(() => {
    setHoverIndex(null);
  }, [bars]);

  const tools: { id: DrawingTool; label: string }[] = [
    { id: "pan", label: "pan" },
    { id: "horizontal", label: "horizontal" },
    { id: "trend", label: "trend" },
    { id: "rectangle", label: "rectangle" },
    { id: "fib", label: "fib" },
    { id: "text", label: "text" },
    { id: "pin", label: "pin" },
    { id: "delete", label: "delete selected" },
  ];
  const bar = hoverIndex != null && bars[hoverIndex] ? bars[hoverIndex] : bars.at(-1);
  const volClass = bar && bar.close >= bar.open ? "up" : "down";
  const readouts = view.readoutAt(hoverIndex);

  return (
    <div className="chart-stack" data-ticker={ticker}>
      <div className="tool-row">
        {tools.map((item) => (
          <IconButton key={item.id} label={item.label} active={tool === item.id} onClick={() => onTool(item.id)}>
            <ToolGlyph name={item.id} />
          </IconButton>
        ))}
        <span className="tool-sep" />
        <span className="chart-window">
          <span>Range</span>
          <Select
            aria-label="Range"
            value={String(rangeMonths)}
            onChange={(event) => onRangeMonths?.(Number(event.target.value))}
          >
            {RANGE_OPTIONS.map((option) => (
              <option key={option.months} value={option.months}>
                {option.label}
              </option>
            ))}
          </Select>
        </span>
        <span className="chart-window">
          <span>Bars</span>
          <Select aria-label="Bars" value={barSize} onChange={(event) => onBarSize?.(event.target.value as BarSize)}>
            {BAR_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </Select>
        </span>
        <IndicatorPicker value={indicatorIds} onChange={onIndicator} />
      </div>
      {bar ? (
        <div className="ohlc">
          <span>{bar.date}</span>
          <span>
            O <b>{formatDong(bar.open)}</b>
          </span>
          <span>
            H <b>{formatDong(bar.high)}</b>
          </span>
          <span>
            L <b>{formatDong(bar.low)}</b>
          </span>
          <span>
            C <b>{formatDong(bar.close)}</b>
          </span>
          <span className={volClass}>Vol {formatDong(bar.volume)}</span>
          {readouts.map((item) => (
            <span key={item.label}>
              {item.label} <b>{item.value}</b>
            </span>
          ))}
        </div>
      ) : null}
      <div className="chart-canvas" style={{ height: view.height }}>
        <ReactECharts
          option={view.option}
          notMerge
          style={{ height: "100%", width: "100%", cursor: tool === "pan" ? "default" : "crosshair" }}
          onChartReady={(chart) => bindDrawingClicks(chart as ECharts, stateRef)}
        />
      </div>
    </div>
  );
}
