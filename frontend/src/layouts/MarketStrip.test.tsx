import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MarketSummary } from "../api";
import { AppShell } from "./AppShell";
import { formatPoints, formatTurnover } from "./MarketStrip";

function json(body: unknown) {
  return Promise.resolve({ ok: true, json: async () => body } as Response);
}

const summary: MarketSummary = {
  sessions: 30,
  as_of: "2026-10-23",
  index: { close: 1774.15, change: 15.52, change_pct: 0.88, closes: [1758.63, 1774.15] },
  vn30: { close: 1920.4, change: -4.2, change_pct: -0.22, closes: [] },
  days: [
    { date: "2026-10-22", up: 100, down: 120, flat: 10, value: 10_000_000_000_000 },
    { date: "2026-10-23", up: 152, down: 154, flat: 70, value: 18_500_000_000_000 },
  ],
  industry_sessions: 7,
  industries: [
    { name: "Banks", volume: 70 },
    { name: "Real Estate", volume: 30 },
  ],
};

const zeros: MarketSummary = {
  ...summary,
  days: summary.days.map((day) => ({ ...day, value: 0 })),
};

function renderShell(path = "/market") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/market" element={<h1 className="page-title">Market</h1>} />
          <Route path="/scans" element={<h1 className="page-title">Scans</h1>} />
          <Route path="/patterns" element={<h1 className="page-title">Patterns</h1>} />
          <Route path="/symbol/:ticker" element={<h1 className="page-title">Symbol</h1>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe("market strip", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("pins the session tape above the page", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo) => {
        const url = String(input);
        if (url.includes("/api/health")) return json({ status: "ok", as_of: null, watermarks: [] });
        if (url.includes("/api/market/summary")) return json(summary);
        return json({});
      }),
    );
    renderShell("/scans");
    expect(screen.getByRole("heading", { name: "Scans" })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /VN-Index/ })).toHaveAttribute("href", "/symbol/VNINDEX");
    expect(screen.getByRole("link", { name: /VN30/ })).toHaveAttribute("href", "/symbol/VN30");
    expect(screen.getByTestId("strip-index")).toHaveClass("up");
    expect(screen.getByTestId("strip-vn30")).toHaveClass("down");
    expect(screen.getByText(formatPoints(1774.15))).toBeInTheDocument();
    expect(screen.getByText(formatPoints(1920.4))).toBeInTheDocument();
    expect(screen.getByText(/152 up/)).toBeInTheDocument();
    expect(screen.getByText(/154 down/)).toBeInTheDocument();
    expect(screen.getByText(/70 flat/)).toBeInTheDocument();
    expect(screen.getByText(formatTurnover(18_500_000_000_000))).toBeInTheDocument();
    expect(screen.getByText(/above average/)).toBeInTheDocument();
    expect(screen.getByTestId("session-date")).toHaveTextContent("2026-10-23");
    expect(screen.getByTestId("session-phase").textContent).toMatch(/Open|Lunch|Auction|Closed/);
    expect(screen.queryByRole("button", { name: "7 sessions" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "30 sessions" })).not.toBeInTheDocument();
    expect(String(vi.mocked(fetch).mock.calls.find((call) => String(call[0]).includes("/api/market/summary"))?.[0])).toBe("/api/market/summary");
    expect(screen.getByTestId("strip-industry")).toHaveTextContent("Banks");
    expect(screen.getByTestId("strip-industry")).toHaveTextContent("70%");
    expect(screen.getByTestId("strip-industry")).toHaveTextContent("7-session avg");
    expect(screen.queryByTestId("strip-industry-areas")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/foreign|coming soon/i);
    expect(screen.getByTestId("strip-index-line")).toBeInTheDocument();
    expect(screen.queryByTestId("strip-value-bars")).not.toBeInTheDocument();
    expect(screen.queryByTestId("strip-breadth-bars")).not.toBeInTheDocument();
    const strip = screen.getByTestId("market-strip");
    const app = document.querySelector(".app");
    const main = document.querySelector("main");
    expect(app?.children[0]).toHaveClass("app-header");
    expect(app?.children[1]).toBe(strip);
    expect(app?.children[2]).toHaveClass("app-body");
    expect(main?.contains(strip)).toBe(false);
    expect(screen.getAllByTestId("market-strip")).toHaveLength(1);
    fireEvent.click(screen.getByRole("link", { name: "Market" }));
    expect(await screen.findByRole("heading", { name: "Market" })).toBeInTheDocument();
    expect(screen.getAllByTestId("market-strip")).toHaveLength(1);
    expect(document.querySelector("main")?.contains(screen.getByTestId("market-strip"))).toBe(false);
  });

  it("says turnover was not stored when every session value is zero", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo) => {
        const url = String(input);
        if (url.includes("/api/market/summary")) return json(zeros);
        return json({ status: "ok", as_of: null, watermarks: [] });
      }),
    );
    renderShell();
    expect(await screen.findByText("Turnover was not stored")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Market" })).toBeInTheDocument();
  });

  it("keeps the page when the summary fails and aborts on unmount", async () => {
    const signals: AbortSignal[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/health")) return json({ status: "ok", as_of: null, watermarks: [] });
        if (!url.includes("/api/market/summary")) return json({});
        const signal = init?.signal;
        if (signal) signals.push(signal);
        return Promise.reject(Object.assign(new Error("down"), { name: "TypeError" }));
      }),
    );
    const view = renderShell("/patterns");
    expect(screen.getByRole("heading", { name: "Patterns" })).toBeInTheDocument();
    expect(await screen.findByText("Summary unavailable")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Patterns" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "30 sessions" })).not.toBeInTheDocument();
    view.unmount();
    await waitFor(() => expect(signals.length).toBeGreaterThan(0));
    expect(signals[0].aborted).toBe(true);
  });

  it("shows the strip on a symbol route", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo) => {
        const url = String(input);
        if (url.includes("/api/market/summary")) return json(summary);
        return json({ status: "ok", as_of: null, watermarks: [] });
      }),
    );
    renderShell("/symbol/VHM");
    expect(screen.getByRole("heading", { name: "Symbol" })).toBeInTheDocument();
    expect(await screen.findByText("HOSE breadth")).toBeInTheDocument();
    expect(screen.getByTestId("strip-industry")).toHaveTextContent("Banks");
  });
});
