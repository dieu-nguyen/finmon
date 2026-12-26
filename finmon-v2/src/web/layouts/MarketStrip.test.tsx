import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MarketSummary } from "../api";
import { AppShell } from "./AppShell";
import { formatPoints } from "./MarketStrip";

function json(body: unknown) {
  return Promise.resolve({ ok: true, json: async () => body } as Response);
}

const summary: MarketSummary = {
  sessions: 30,
  as_of: "2026-10-23",
  index: { close: 1774.15, change: 15.52, change_pct: 0.88, closes: [1758.63, 1774.15] },
  vn30: { close: 1920.4, change: -4.2, change_pct: -0.22, closes: [1900, 1920.4] },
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
    expect(screen.queryByText("HOSE value")).not.toBeInTheDocument();
    expect(screen.getByTestId("session-date")).toHaveTextContent("last stored bar until 2026-10-23");
    expect(screen.getByTestId("session-phase")).toHaveTextContent(/^Market (Open|Lunch|Auction|Closed)$/);
    expect(screen.queryByRole("button", { name: "7 sessions" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "30 sessions" })).not.toBeInTheDocument();
    expect(String(vi.mocked(fetch).mock.calls.find((call) => String(call[0]).includes("/api/market/summary"))?.[0])).toBe("/api/market/summary");
    expect(screen.getByTestId("strip-industry")).toHaveTextContent("Banks");
    expect(screen.getByTestId("strip-industry")).toHaveTextContent("70%");
    expect(screen.getByTestId("strip-industry")).toHaveTextContent("7-session avg");
    expect(screen.getByTestId("strip-industry-bar").querySelector(".share")).toHaveStyle({ width: "70%" });
    expect(screen.getByTestId("strip-industry-bar").querySelector(".rest")).toHaveStyle({ width: "30%" });
    expect(screen.queryByTestId("strip-industry-areas")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/foreign|coming soon/i);
    expect(screen.getByTestId("strip-index-line")).toBeInTheDocument();
    expect(screen.getByTestId("strip-vn30-line")).toBeInTheDocument();
    expect(screen.queryByTestId("market-strip")).not.toBeInTheDocument();
    const header = document.querySelector(".app-header");
    const app = document.querySelector(".app");
    const main = document.querySelector("main");
    expect(app?.children[0]).toHaveClass("app-header");
    expect(app?.children[1]).toHaveClass("app-body");
    expect(header?.contains(screen.getByTestId("strip-breadth"))).toBe(true);
    expect(header?.contains(screen.getByTestId("strip-industry"))).toBe(true);
    expect(header?.contains(screen.getByTestId("session-phase"))).toBe(true);
    expect(main?.contains(screen.getByTestId("strip-breadth"))).toBe(false);
    const account = screen.getByRole("button", { name: "Account" });
    const find = screen.getByRole("searchbox", { name: "Find a ticker" });
    const rule = document.querySelector(".header-rule");
    expect(rule).not.toBeNull();
    expect(find).toHaveAttribute("placeholder", "VCB, SSI, VHM");
    expect(screen.getByRole("button", { name: "Look up" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "finmon" })).toBeInTheDocument();
    expect(screen.queryByText("finmon")).not.toBeInTheDocument();
    expect(screen.getByTestId("session-phase").compareDocumentPosition(find) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(find.compareDocumentPosition(rule!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(rule!.compareDocumentPosition(account) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: "Market" }));
    expect(await screen.findByRole("heading", { name: "Market" })).toBeInTheDocument();
    expect(screen.queryByTestId("market-strip")).not.toBeInTheDocument();
  });

  it("closes the left navigation and lists Market, Scan, Trade, Alert, Pattern", () => {
    vi.stubGlobal("fetch", vi.fn(() => json({})));
    renderShell();
    expect(screen.queryByText("Terminal")).not.toBeInTheDocument();
    expect(screen.queryByText("Vietnam Market")).not.toBeInTheDocument();
    expect([...document.querySelectorAll(".nav-link")].map((link) => link.textContent)).toEqual([
      "Market",
      "Scan",
      "Trade",
      "Alert",
      "Pattern",
      "Admin",
      "Settings",
      "Sign out",
    ]);
    const toggle = screen.getByRole("button", { name: "Collapse navigation" });
    expect(toggle.closest(".nav")).not.toBeNull();
    expect(document.querySelector(".app-header .nav-toggle")).toBeNull();
    fireEvent.click(toggle);
    expect(document.querySelector(".nav")).not.toBeNull();
    expect(document.querySelector(".app-body")).toHaveClass("nav-collapsed");
    expect(screen.getByRole("link", { name: "Scan" })).toBeInTheDocument();
    expect(document.querySelector(".app-header .nav-toggle")).toBeNull();
    expect(screen.queryByRole("separator", { name: "Resize navigation" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Expand navigation" }));
    expect(document.querySelector(".app-body")).not.toHaveClass("nav-collapsed");
    expect(screen.getByRole("separator", { name: "Resize navigation" })).toBeInTheDocument();
  });

  it("drags the navigation between 160 and 360 pixels", () => {
    localStorage.removeItem("finmon-nav-width");
    vi.stubGlobal("fetch", vi.fn(() => json({})));
    renderShell();
    const separator = screen.getByRole("separator", { name: "Resize navigation" });
    const body = document.querySelector(".app-body");
    expect(body).toHaveStyle({ "--nav-w": "224px" });
    fireEvent.mouseDown(separator, { clientX: 224, button: 0 });
    fireEvent.mouseMove(document, { clientX: 500 });
    expect(body).toHaveStyle({ "--nav-w": "360px" });
    fireEvent.mouseMove(document, { clientX: 0 });
    expect(body).toHaveStyle({ "--nav-w": "160px" });
    fireEvent.mouseUp(document);
    expect(localStorage.getItem("finmon-nav-width")).toBe("160");
    fireEvent.keyDown(separator, { key: "ArrowRight" });
    expect(body).toHaveStyle({ "--nav-w": "168px" });
    localStorage.removeItem("finmon-nav-width");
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
    expect(screen.queryByText("HOSE value")).not.toBeInTheDocument();
  });

  it("opens a ticker from the header search", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo) => {
        const url = String(input);
        if (url.includes("/api/market/summary")) return json(summary);
        if (url.includes("/api/symbols")) {
          return json({
            items: [
              {
                ticker: "VHM",
                name: "Vinhomes",
                board: "HOSE",
                type: "stock",
                listed: true,
                last: null,
                change: null,
                volume: null,
                watchlist: false,
              },
            ],
            total: 1,
            limit: 8,
            offset: 0,
          });
        }
        return json({ status: "ok", as_of: null, watermarks: [] });
      }),
    );
    renderShell("/market");
    fireEvent.change(screen.getByRole("searchbox", { name: "Find a ticker" }), { target: { value: "vhm" } });
    fireEvent.click(await screen.findByRole("option", { name: /VHM/ }));
    expect(await screen.findByRole("heading", { name: "Symbol" })).toBeInTheDocument();
  });
});
