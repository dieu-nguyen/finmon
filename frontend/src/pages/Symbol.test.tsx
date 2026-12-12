import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SymbolPage } from "./Symbol";

vi.mock("../chart/DailyChart", () => ({
  DailyChart: ({ ticker }: { ticker: string }) => <div data-testid="daily-chart">{ticker}</div>,
}));

const company = {
  ticker: "TIG",
  profile: [{ organ_name: "Công ty Cổ phần Tập đoàn Đầu tư Thăng Long", com_group_code: "HNXIndex" }],
  statements: {
    income: [{ item_id: "net_sales", "2024": 1000, "2025": 2000 }],
    balance: [],
    cashflow: [],
  },
  ratios: [],
};

function json(body: unknown) {
  return Promise.resolve({
    ok: true,
    json: async () => body,
  } as Response);
}

function renderSymbol() {
  return render(
    <MemoryRouter initialEntries={["/symbol/tig"]}>
      <Routes>
        <Route path="/symbol/:ticker" element={<SymbolPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Symbol side panel", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("opens on Company inside the rail, with Note second and the chart in the main column", async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo) => {
        const url = String(input);
        urls.push(url);
        if (url.includes("/bars")) return json([{ date: "2026-01-02", open: 1, high: 2, low: 1, close: 2, volume: 10 }]);
        if (url.endsWith("/company/profile")) return json({ ticker: "TIG", profile: company.profile });
        if (url.endsWith("/company/statements")) return json({ ticker: "TIG", statements: company.statements, ratios: company.ratios });
        if (url.endsWith("/page-note")) return json({ body: "thesis" });
        if (url.includes("/indicators")) return json({ "sma:20": [null] });
        if (url.endsWith("/drawings")) return json([]);
        return json({ ticker: "TIG", name: "Thang Long", board: "HNX", type: "stock", listed: true, last: 2, change: 0.01, volume: 10, watchlist: false });
      }),
    );

    renderSymbol();

    const name = await screen.findByText("Công ty Cổ phần Tập đoàn Đầu tư Thăng Long");
    expect(name.closest(".rail")).not.toBeNull();
    expect(name.closest(".chart-frame")).toBeNull();
    expect(document.querySelector(".company-screen")).toBeNull();
    expect(screen.getByText("Revenue").closest(".rail")).not.toBeNull();
    expect(screen.getByTestId("daily-chart").closest(".chart-frame")).not.toBeNull();

    const tabs = screen.getAllByRole("button").filter((button) => ["Company", "Note", "Alert", "Scan"].includes(button.textContent ?? ""));
    expect(tabs.map((button) => button.textContent)).toEqual(["Company", "Note", "Alert", "Scan"]);
    expect(tabs[0]).toHaveTextContent("Company");
    expect(tabs[0]).not.toHaveTextContent("Scan");
    expect(tabs[tabs.length - 1]).toHaveTextContent("Scan");
    expect(tabs[0]).toHaveStyle({ fontWeight: "600" });
    expect(screen.queryByRole("combobox", { name: "Patterns" })).not.toBeInTheDocument();
    expect(urls.some((url) => url.endsWith("/company/profile"))).toBe(true);
    expect(urls.some((url) => url.endsWith("/company/statements"))).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Note" }));
    expect(screen.getByLabelText("Note")).toHaveValue("thesis");
    expect(screen.getByRole("button", { name: "Save note" })).toBeInTheDocument();
    expect(screen.queryByText("Revenue")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Alert" }));
    expect(screen.getByRole("button", { name: "Add alert" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Note")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Scan" }));
    const scan = within(document.querySelector(".rail-body") as HTMLElement);
    expect(scan.getByRole("combobox", { name: "Patterns" }).closest(".rail")).not.toBeNull();
    expect(scan.getByRole("combobox", { name: "Patterns" }).closest(".chart-frame")).toBeNull();
    expect(document.querySelector(".symbol-page > .scan-bar")).toBeNull();
  });

  it("fills a paper buy for this ticker from the trade area under the chart", async () => {
    const emptyBook = {
      starting_cash: 1_000_000_000,
      cash: 1_000_000_000,
      equity: 1_000_000_000,
      market_value: 0,
      realized_pnl: 0,
      unrealized_pnl: 0,
      total_pnl: 0,
      positions: [],
      fills: [],
    };
    const filled = {
      ...emptyBook,
      cash: 991_000_000,
      equity: 1_000_000_000,
      market_value: 9_000_000,
      positions: [
        {
          ticker: "TIG",
          name: "Thang Long",
          quantity: 100,
          avg_cost: 90000,
          last: 90000,
          market_value: 9_000_000,
          unrealized_pnl: 0,
          change_pct: 0,
        },
      ],
      fills: [{ id: 1, ticker: "TIG", side: "buy", quantity: 100, price: 90000, realized_pnl: 0, created_at: "2026-11-14T08:00:00" }],
    };
    const fetchMock = vi.fn((input: RequestInfo, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/bars")) return json([{ date: "2026-01-02", open: 1, high: 2, low: 1, close: 2, volume: 10 }]);
      if (url.endsWith("/company/profile")) return json({ ticker: "TIG", profile: company.profile });
      if (url.endsWith("/company/statements")) return json({ ticker: "TIG", statements: company.statements, ratios: company.ratios });
      if (url.endsWith("/page-note")) return json({ body: "thesis" });
      if (url.includes("/indicators")) return json({ "sma:20": [null] });
      if (url.endsWith("/drawings")) return json([]);
      if (url.includes("/named-patterns")) return json({ as_of: null, patterns: [], matches: [] });
      if (url.includes("/api/paper/orders") && init?.method === "POST") return json(filled);
      if (url.includes("/api/paper")) return json(emptyBook);
      return json({ ticker: "TIG", name: "Thang Long", board: "HNX", type: "stock", listed: true, last: 90000, change: 0.01, volume: 10, watchlist: false });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderSymbol();
    await screen.findByText("Công ty Cổ phần Tập đoàn Đầu tư Thăng Long");
    expect(await screen.findByText("1.000.000.000")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Trade" })).not.toBeInTheDocument();
    const dock = document.querySelector(".symbol-trade-dock");
    expect(dock?.closest(".rail")).toBeNull();
    expect(dock?.closest(".symbol-main")).not.toBeNull();
    expect(screen.queryByLabelText("Ticker")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Quantity"), { target: { value: "100" } });
    fireEvent.click(screen.getByRole("button", { name: "Fill" }));
    expect(await screen.findAllByText("100")).toHaveLength(2);
    const order = fetchMock.mock.calls.find((call) => String(call[0]).includes("/api/paper/orders"));
    expect(order?.[1]?.method).toBe("POST");
    expect(JSON.parse(String(order?.[1]?.body))).toEqual({ side: "buy", ticker: "TIG", quantity: 100 });
  });

  it("shows the company name while statements are still loading", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo) => {
        const url = String(input);
        if (url.includes("/bars")) return json([{ date: "2026-01-02", open: 1, high: 2, low: 1, close: 2, volume: 10 }]);
        if (url.endsWith("/company/profile")) return json({ ticker: "TIG", profile: company.profile });
        if (url.endsWith("/company/statements")) {
          return gate.then(() => json({ ticker: "TIG", statements: company.statements, ratios: company.ratios }));
        }
        if (url.endsWith("/page-note")) return json({ body: "" });
        if (url.includes("/indicators")) return json({ "sma:20": [null] });
        if (url.endsWith("/drawings")) return json([]);
        if (url.includes("/named-patterns")) return json({ as_of: null, patterns: [], matches: [] });
        return json({ ticker: "TIG", name: "Thang Long", board: "HNX", type: "stock", listed: true, last: 2, change: 0.01, volume: 10, watchlist: false });
      }),
    );

    renderSymbol();

    expect(await screen.findByText("Công ty Cổ phần Tập đoàn Đầu tư Thăng Long")).toBeInTheDocument();
    expect(screen.queryByText("Revenue")).not.toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Loading statements" })).toBeInTheDocument();

    release();
    expect(await screen.findByText("Revenue")).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Loading statements" })).not.toBeInTheDocument();
  });
});
