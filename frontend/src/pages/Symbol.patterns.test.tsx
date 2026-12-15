import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PATTERN_GUIDE } from "../patterns/catalog";

const IMPLEMENTED = [
  "double_bottom",
  "double_top",
  "head_and_shoulders",
  "inverse_head_and_shoulders",
  "triple_top",
  "triple_bottom",
  "bull_flag",
  "bear_flag",
  "bull_pennant",
  "bear_pennant",
  "ascending_triangle",
  "descending_triangle",
  "symmetrical_triangle",
  "cup_and_handle",
  "rectangle",
  "rounding_bottom",
  "rounding_top",
  "falling_wedge",
  "rising_wedge",
  "broadening",
  "ascending_channel",
  "descending_channel",
  "volatility_contraction",
] as const;
import { SymbolPage } from "./Symbol";

vi.mock("echarts-for-react", () => ({
  default: ({
    option,
  }: {
    option: {
      series?: { type?: string; markPoint?: { data?: { coord?: string[] }[] }; markLine?: { data?: unknown[] } }[];
    };
  }) => {
    const price = option.series?.find((item) => item.type === "candlestick");
    return (
      <div
        data-testid="chart-option"
        data-marks={JSON.stringify(price?.markPoint?.data ?? [])}
        data-lines={JSON.stringify(price?.markLine?.data ?? [])}
      />
    );
  },
}));

const bars = [
  { date: "2026-08-01", open: 10, high: 12, low: 9, close: 11, volume: 100 },
  { date: "2026-09-18", open: 10, high: 12, low: 9, close: 11, volume: 100 },
  { date: "2026-09-20", open: 10, high: 12, low: 9, close: 11, volume: 100 },
  { date: "2026-09-28", open: 10, high: 12, low: 9, close: 11, volume: 100 },
];
const catalog = [
  { id: "double_bottom", label: "Double bottom" },
  { id: "double_top", label: "Double top" },
  { id: "head_and_shoulders", label: "Head and shoulders" },
  { id: "inverse_head_and_shoulders", label: "Inverse head and shoulders" },
];

function json(body: unknown) {
  return Promise.resolve({
    ok: true,
    json: async () => body,
  } as Response);
}

function tabs() {
  return screen.getAllByRole("button").filter((button) => ["Company", "Note", "Alert", "Scan"].includes(button.textContent ?? ""));
}

function openScan() {
  fireEvent.click(screen.getByRole("button", { name: "Scan" }));
  return within(document.querySelector(".rail-body") as HTMLElement);
}

function renderSymbol(path = "/symbol/VHM") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/symbol/:ticker" element={<SymbolPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Symbol named-pattern readout", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads a stored result on open and does not scan until Scan is clicked", async () => {
    const calls: { url: string; method: string }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        calls.push({ url, method });
        if (url.includes("/pattern-catalog")) return json(catalog);
        if (url.includes("/bars")) return json(bars);
        if (url.includes("/named-patterns") && method === "POST") {
          return json({
            ticker: "VHM",
            as_of: "2026-09-28",
            patterns: ["double_bottom"],
            matches: [
              {
                pattern: "double_bottom",
                state: "forming",
                score: 0.8,
                window_start: "2026-09-20",
                window_end: "2026-09-28",
                swings: { pattern: "double_bottom", points: [{ role: "low", date: "2026-09-20", price: 90 }], neckline: [] },
              },
            ],
          });
        }
        if (url.includes("/named-patterns")) return json({ ticker: "VHM", as_of: null, patterns: [], matches: [] });
        if (url.includes("/company")) return json({ ticker: "VHM", profile: [], statements: {}, ratios: [] });
        if (url.endsWith("/page-note")) return json({ body: "" });
        if (url.endsWith("/drawings")) return json([]);
        if (url.includes("/indicators")) return json({ dates: ["2026-09-28"], "sma:20": [10] });
        return json({ ticker: "VHM", name: "Vinhomes", board: "HOSE", type: "stock", listed: true, last: 11, change: 0, volume: 100, watchlist: false });
      }),
    );

    renderSymbol();
    const order = tabs();
    expect(order.map((button) => button.textContent)).toEqual(["Company", "Note", "Alert", "Scan"]);
    expect(order[0]).toHaveTextContent("Company");
    expect(order[0]).not.toHaveTextContent("Scan");
    expect(order[order.length - 1]).toHaveTextContent("Scan");
    expect(screen.queryByRole("combobox", { name: "Patterns" })).not.toBeInTheDocument();
    expect(document.querySelector(".symbol-page > .scan-bar")).toBeNull();

    const scan = openScan();
    expect(await scan.findByText("No named pattern scan yet")).toBeInTheDocument();
    expect(scan.getByRole("button", { name: "Scan" })).toBeDisabled();
    expect(scan.getByRole("combobox", { name: "Patterns" }).closest(".chart-frame")).toBeNull();
    const namedCalls = calls.filter((call) => call.url.includes("/named-patterns"));
    expect(namedCalls.length).toBeGreaterThan(0);
    expect(namedCalls.every((call) => call.method === "GET")).toBe(true);
    expect(calls.some((call) => call.method === "POST")).toBe(false);
    expect(screen.queryByText("Failed to load symbol")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Company" })).toBeInTheDocument();

    fireEvent.click(scan.getByRole("combobox", { name: "Patterns" }));
    fireEvent.click(screen.getByRole("option", { name: "Double bottom" }));
    expect(scan.getByRole("button", { name: "Scan" })).toBeEnabled();
    fireEvent.click(scan.getByRole("button", { name: "Scan" }));

    expect(await screen.findByRole("button", { name: /Forming/ })).toHaveTextContent("Double bottom");
    const posts = calls.filter((call) => call.url.includes("/named-patterns") && call.method === "POST");
    expect(posts).toHaveLength(1);
  });

  it("shows the stored match and keeps swing marks when the indicator changes", async () => {
    const match = {
      pattern: "double_bottom",
      state: "confirmed",
      score: 0.91,
      window_start: "2026-09-20",
      window_end: "2026-09-28",
      run_id: 12,
      scanned_at: "2026-10-17T07:05:00",
      swings: {
        pattern: "double_bottom",
        points: [
          { role: "low", date: "2026-09-20", price: 90 },
          { role: "peak", date: "2026-09-24", price: 120 },
          { role: "low", date: "2026-09-28", price: 91 },
        ],
        neckline: [
          { date: "2026-09-24", price: 120 },
          { date: "2026-09-28", price: 120 },
        ],
      },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/pattern-catalog")) return json(catalog);
        if (url.includes("/bars")) return json(bars);
        if (url.includes("/named-patterns")) {
          expect(init?.method ?? "GET").toBe("GET");
          return json({ ticker: "VHM", as_of: "2026-09-28", patterns: ["double_bottom"], matches: [match] });
        }
        if (url.includes("/company")) return json({ ticker: "VHM", profile: [], statements: {}, ratios: [] });
        if (url.endsWith("/page-note")) return json({ body: "" });
        if (url.endsWith("/drawings")) return json([]);
        if (url.includes("/indicators")) return json({ dates: ["2026-09-28"], "sma:20": [10], "rsi:14": [40] });
        return json({ ticker: "VHM", name: "Vinhomes", board: "HOSE", type: "stock", listed: true, last: 11, change: 0, volume: 100, watchlist: false });
      }),
    );

    renderSymbol();
    expect(tabs()[0]).toHaveTextContent("Company");
    expect(tabs()[tabs().length - 1]).toHaveTextContent("Scan");
    const scan = openScan();
    expect(await scan.findByRole("button", { name: /Confirmed/ })).toHaveTextContent("Double bottom");
    expect(scan.getByRole("button", { name: /Confirmed/ })).toHaveTextContent("0.91");
    expect(scan.getByRole("button", { name: /Confirmed/ })).toHaveTextContent("12");
    expect(scan.getByRole("button", { name: /Confirmed/ })).toHaveTextContent("Scanned 17 Oct 2026, 14:05");
    expect(scan.getByRole("button", { name: /Confirmed/ })).toHaveAttribute("aria-pressed", "true");

    await waitFor(() => {
      const marks = JSON.parse(screen.getByTestId("chart-option").getAttribute("data-marks") || "[]") as { coord?: string[] }[];
      expect(marks.some((mark) => mark.coord?.[0] === "2026-09-20")).toBe(true);
      const lines = JSON.parse(screen.getByTestId("chart-option").getAttribute("data-lines") || "[]") as unknown[];
      expect(lines.length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole("combobox", { name: "Indicator" }));
    fireEvent.click(screen.getByRole("option", { name: "RSI (14)" }));

    await waitFor(() => {
      const marks = JSON.parse(screen.getByTestId("chart-option").getAttribute("data-marks") || "[]") as { coord?: string[] }[];
      expect(marks.some((mark) => mark.coord?.[0] === "2026-09-20")).toBe(true);
    });
  });

  it("selects the highest score and draws that match until another row is chosen", async () => {
    const low = {
      pattern: "double_top",
      state: "forming",
      score: 0.72,
      window_start: "2026-09-18",
      window_end: "2026-09-28",
      swings: { pattern: "double_top", points: [{ role: "high", date: "2026-09-18", price: 140 }], neckline: [] },
    };
    const high = {
      pattern: "double_bottom",
      state: "confirmed",
      score: 0.91,
      window_start: "2026-09-20",
      window_end: "2026-09-28",
      swings: {
        pattern: "double_bottom",
        points: [{ role: "low", date: "2026-09-20", price: 90 }],
        neckline: [
          { date: "2026-09-24", price: 120 },
          { date: "2026-09-28", price: 120 },
        ],
      },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo) => {
        const url = String(input);
        if (url.includes("/pattern-catalog")) return json(catalog);
        if (url.includes("/bars")) return json(bars);
        if (url.includes("/named-patterns")) {
          return json({ ticker: "VHM", as_of: "2026-09-28", patterns: ["double_top", "double_bottom"], matches: [low, high] });
        }
        if (url.includes("/drawings")) {
          return json([{ tool: "horizontal", points: [{ date: "2026-09-28", price: 11 }] }]);
        }
        if (url.includes("/company")) return json({ ticker: "VHM", profile: [], statements: {}, ratios: [] });
        if (url.endsWith("/page-note")) return json({ body: "" });
        if (url.includes("/indicators")) return json({ dates: ["2026-09-28"], "sma:20": [10] });
        return json({ ticker: "VHM", name: "Vinhomes", board: "HOSE", type: "stock", listed: true, last: 11, change: 0, volume: 100, watchlist: false });
      }),
    );

    renderSymbol();
    await waitFor(() => {
      const marks = JSON.parse(screen.getByTestId("chart-option").getAttribute("data-marks") || "[]") as { coord?: string[] }[];
      const lines = JSON.parse(screen.getByTestId("chart-option").getAttribute("data-lines") || "[]") as { yAxis?: number }[];
      expect(marks.some((mark) => mark.coord?.[0] === "2026-09-20")).toBe(true);
      expect(marks.some((mark) => mark.coord?.[0] === "2026-09-18")).toBe(false);
      expect(lines.some((line) => line.yAxis === 11)).toBe(true);
    });

    const scan = openScan();
    const chosen = await scan.findByRole("button", { name: /^Double bottom/ });
    expect(chosen).toHaveAttribute("aria-pressed", "true");
    expect(scan.getByRole("button", { name: /^Double top/ })).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(scan.getByRole("button", { name: /^Double top/ }));
    await waitFor(() => {
      const marks = JSON.parse(screen.getByTestId("chart-option").getAttribute("data-marks") || "[]") as { coord?: string[] }[];
      const lines = JSON.parse(screen.getByTestId("chart-option").getAttribute("data-lines") || "[]") as { yAxis?: number }[];
      expect(marks.some((mark) => mark.coord?.[0] === "2026-09-18")).toBe(true);
      expect(marks.some((mark) => mark.coord?.[0] === "2026-09-20")).toBe(false);
      expect(lines.some((line) => line.yAxis === 11)).toBe(true);
    });
    expect(scan.getByRole("button", { name: /^Double top/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps a market-scan hit on the chart until a Scan tab row is selected", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo) => {
        const url = String(input);
        if (url.includes("/pattern-catalog")) return json(catalog);
        if (url.includes("/bars")) return json(bars);
        if (url.includes("/named-scans")) {
          return json({
            as_of: "2026-09-28",
            patterns: ["double_top"],
            scope: "all",
            tickers: [],
            hits: [
              {
                ticker: "VHM",
                name: "Vinhomes",
                score: 0.88,
                window_start: "2026-09-18",
                window_end: "2026-09-28",
                state: "forming",
                pattern: "double_top",
                swings: { pattern: "double_top", points: [{ role: "high", date: "2026-09-18", price: 140 }], neckline: [] },
              },
            ],
          });
        }
        if (url.includes("/named-patterns")) {
          return json({
            ticker: "VHM",
            as_of: "2026-09-28",
            patterns: ["double_bottom"],
            matches: [
              {
                pattern: "double_bottom",
                state: "confirmed",
                score: 0.95,
                window_start: "2026-09-20",
                window_end: "2026-09-28",
                swings: { pattern: "double_bottom", points: [{ role: "low", date: "2026-09-20", price: 90 }], neckline: [] },
              },
            ],
          });
        }
        if (url.includes("/company")) return json({ ticker: "VHM", profile: [], statements: {}, ratios: [] });
        if (url.endsWith("/page-note")) return json({ body: "" });
        if (url.endsWith("/drawings")) return json([]);
        if (url.includes("/indicators")) return json({ dates: ["2026-09-28"], "sma:20": [10] });
        return json({ ticker: "VHM", name: "Vinhomes", board: "HOSE", type: "stock", listed: true, last: 11, change: 0, volume: 100, watchlist: false });
      }),
    );

    renderSymbol("/symbol/VHM?pattern=double_top");
    await waitFor(() => {
      const marks = JSON.parse(screen.getByTestId("chart-option").getAttribute("data-marks") || "[]") as { coord?: string[] }[];
      expect(marks.some((mark) => mark.coord?.[0] === "2026-09-18")).toBe(true);
      expect(marks.some((mark) => mark.coord?.[0] === "2026-09-20")).toBe(false);
    });

    const scan = openScan();
    expect(await scan.findByRole("button", { name: /^Double top/ })).toHaveAttribute("aria-pressed", "true");
    expect(scan.getByRole("button", { name: /^Double bottom/ })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(scan.getByRole("button", { name: /^Double bottom/ }));
    await waitFor(() => {
      const marks = JSON.parse(screen.getByTestId("chart-option").getAttribute("data-marks") || "[]") as { coord?: string[] }[];
      expect(marks.some((mark) => mark.coord?.[0] === "2026-09-20")).toBe(true);
      expect(marks.some((mark) => mark.coord?.[0] === "2026-09-18")).toBe(false);
    });
  });

  it("shows session age and marks a match past 10 sessions", async () => {
    const fresh = {
      pattern: "double_bottom",
      state: "forming",
      score: 0.8,
      window_start: "2026-09-20",
      window_end: "2026-09-28",
      run_id: 4,
      scanned_at: "2026-10-17T07:05:00",
      sessions_behind: 8,
      swings: { pattern: "double_bottom", points: [{ role: "low", date: "2026-09-20", price: 90 }], neckline: [] },
    };
    const aged = {
      pattern: "double_top",
      state: "confirmed",
      score: 0.74,
      window_start: "2026-08-01",
      window_end: "2026-09-28",
      run_id: 3,
      scanned_at: "2026-10-16T01:30:00",
      sessions_behind: 11,
      swings: { pattern: "double_top", points: [{ role: "high", date: "2026-08-01", price: 140 }], neckline: [] },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo) => {
        const url = String(input);
        if (url.includes("/pattern-catalog")) return json(catalog);
        if (url.includes("/bars")) return json(bars);
        if (url.includes("/named-patterns")) {
          return json({ ticker: "VHM", as_of: "2026-09-28", patterns: ["double_bottom", "double_top"], matches: [fresh, aged] });
        }
        if (url.includes("/company")) return json({ ticker: "VHM", profile: [], statements: {}, ratios: [] });
        if (url.endsWith("/page-note")) return json({ body: "" });
        if (url.endsWith("/drawings")) return json([]);
        if (url.includes("/indicators")) return json({ dates: ["2026-09-28"], "sma:20": [10] });
        return json({ ticker: "VHM", name: "Vinhomes", board: "HOSE", type: "stock", listed: true, last: 11, change: 0, volume: 100, watchlist: false });
      }),
    );

    renderSymbol();
    const order = tabs();
    expect(order.map((button) => button.textContent)).toEqual(["Company", "Note", "Alert", "Scan"]);
    const scan = openScan();
    const young = await scan.findByRole("button", { name: /8 sessions/ });
    const old = scan.getByRole("button", { name: /11 sessions/ });
    expect(young).toHaveTextContent("8 sessions");
    expect(young).toHaveTextContent("Scanned 17 Oct 2026, 14:05");
    expect(young).not.toHaveTextContent("Past 10");
    expect(young).not.toHaveClass("past");
    expect(old).toHaveTextContent("11 sessions");
    expect(old).toHaveTextContent("Past 10");
    expect(old).toHaveTextContent("Scanned 16 Oct 2026, 08:30");
    expect(old).toHaveClass("past");
    expect(scan.getByRole("button", { name: "Scan" })).toBeInTheDocument();

    fireEvent.click(old);
    await waitFor(() => {
      const marks = JSON.parse(screen.getByTestId("chart-option").getAttribute("data-marks") || "[]") as { coord?: string[] }[];
      expect(marks.some((mark) => mark.coord?.[0] === "2026-08-01")).toBe(true);
    });
    expect(old).toHaveAttribute("aria-pressed", "true");
  });

  it("lists all 23 patterns in the scan filter and leaves each one selectable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo) => {
        const url = String(input);
        if (url.includes("/pattern-catalog")) return json(catalog);
        if (url.includes("/bars")) return json(bars);
        if (url.includes("/named-patterns")) return json({ ticker: "VHM", as_of: null, patterns: [], matches: [] });
        if (url.includes("/company")) return json({ ticker: "VHM", profile: [], statements: {}, ratios: [] });
        if (url.endsWith("/page-note")) return json({ body: "" });
        if (url.endsWith("/drawings")) return json([]);
        if (url.includes("/indicators")) return json({ dates: ["2026-09-28"] });
        return json({ ticker: "VHM", name: "Vinhomes", board: "HOSE", type: "stock", listed: true, last: 11, change: 0, volume: 100, watchlist: false });
      }),
    );

    renderSymbol();
    const scan = openScan();
    fireEvent.click(await scan.findByRole("combobox", { name: "Patterns" }));
    const menu = () => screen.getByRole("listbox", { name: "Patterns" });
    const options = () => within(menu()).getAllByRole("option");
    const optionIds = options().map((option) => option.id);
    expect(PATTERN_GUIDE.map((pattern) => pattern.id).sort()).toEqual([...IMPLEMENTED].sort());
    expect(options()[0]).toHaveTextContent("All");
    expect(options()[0]).toHaveAttribute("aria-selected", "false");
    expect(options()).toHaveLength(IMPLEMENTED.length + 1);
    for (const id of IMPLEMENTED) {
      const option = options().find((row) => row.id.endsWith(`-${id}`));
      expect(optionIds.some((optionId) => optionId.endsWith(`-${id}`))).toBe(true);
      expect(option).toBeTruthy();
      expect(option).not.toHaveAttribute("aria-disabled");
      expect(option).not.toHaveTextContent("Not available yet");
    }
    const wedge = within(menu()).getByRole("option", { name: "Rising wedge" });
    fireEvent.click(wedge);
    expect(wedge).toHaveAttribute("aria-selected", "true");
    fireEvent.change(scan.getByRole("combobox", { name: "Patterns" }), { target: { value: "" } });
    expect(within(menu()).getAllByRole("option")).toHaveLength(IMPLEMENTED.length + 1);
  });

  it("selects every pattern from All and still scans only this symbol", async () => {
    const posts: { url: string; patterns: string[] }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        if (url.includes("/pattern-catalog")) return json(catalog);
        if (url.includes("/bars")) return json(bars);
        if (url.includes("/named-patterns") && method === "POST") {
          posts.push({ url, patterns: (JSON.parse(String(init?.body)) as { patterns: string[] }).patterns });
          return json({ ticker: "VHM", as_of: "2026-09-28", patterns: posts[posts.length - 1]?.patterns ?? [], matches: [] });
        }
        if (url.includes("/named-patterns")) return json({ ticker: "VHM", as_of: null, patterns: [], matches: [] });
        if (url.includes("/company")) return json({ ticker: "VHM", profile: [], statements: {}, ratios: [] });
        if (url.endsWith("/page-note")) return json({ body: "" });
        if (url.endsWith("/drawings")) return json([]);
        if (url.includes("/indicators")) return json({ dates: ["2026-09-28"] });
        return json({ ticker: "VHM", name: "Vinhomes", board: "HOSE", type: "stock", listed: true, last: 11, change: 0, volume: 100, watchlist: false });
      }),
    );

    renderSymbol();
    const scan = openScan();
    fireEvent.click(await scan.findByRole("combobox", { name: "Patterns" }));
    const menu = () => screen.getByRole("listbox", { name: "Patterns" });
    fireEvent.click(within(menu()).getByRole("option", { name: "All" }));
    expect(within(menu()).getByRole("option", { name: "All" })).toHaveAttribute("aria-selected", "true");
    expect(within(menu()).getByRole("option", { name: "Rising wedge" })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(scan.getByRole("combobox", { name: "Patterns" }), { key: "Escape" });
    const closed = scan.getByRole("combobox", { name: "Patterns" });
    expect(closed).toHaveTextContent("All");
    expect(closed).not.toHaveTextContent("Rising wedge");
    expect(posts).toHaveLength(0);

    fireEvent.click(closed);
    fireEvent.click(within(menu()).getByRole("option", { name: "Rising wedge" }));
    expect(within(menu()).getByRole("option", { name: "All" })).toHaveAttribute("aria-selected", "false");
    expect(within(menu()).getByRole("option", { name: "Double bottom" })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(scan.getByRole("combobox", { name: "Patterns" }), { key: "Escape" });
    const after = scan.getByRole("combobox", { name: "Patterns" });
    expect(within(after).queryByText("All")).not.toBeInTheDocument();
    expect(within(after).getByText("Double bottom")).toBeInTheDocument();
    expect(within(after).queryByText("Rising wedge")).not.toBeInTheDocument();
    expect(posts).toHaveLength(0);

    fireEvent.click(scan.getByRole("button", { name: "Scan" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.url).toContain("/api/symbols/VHM/named-patterns");
    expect(posts[0]?.patterns).toEqual(PATTERN_GUIDE.map((row) => row.id).filter((id) => id !== "rising_wedge"));
  });
});
