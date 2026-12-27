import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PatternLesson } from "./PatternLesson";

vi.mock("../chart/DailyChart", () => ({
  DailyChart: ({ ticker }: { ticker: string }) => <div data-testid="daily-chart">{ticker}</div>,
}));

function renderLesson(id = "double_bottom") {
  return render(
    <MemoryRouter initialEntries={[`/patterns/${id}`]}>
      <Routes>
        <Route path="/patterns/:patternId" element={<PatternLesson />} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("Pattern lesson", () => {
  it("explains the double bottom and shows history examples and the video", async () => {
    const fetchMock = vi.fn((input: RequestInfo) => {
      const url = String(input);
      if (url === "/api/pattern-lessons/double_bottom") {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            pattern: "double_bottom",
            examples: [
              {
                ticker: "AAA",
                name: "Example Co",
                score: 0.91,
                state: "confirmed",
                window_start: "2024-01-02",
                window_end: "2024-03-01",
                swings: {
                  pattern: "double_bottom",
                  points: [
                    { role: "low", date: "2024-01-10", price: 10 },
                    { role: "peak", date: "2024-02-01", price: 14 },
                    { role: "low", date: "2024-02-20", price: 10 },
                  ],
                  neckline: [],
                  confirmed_on: "2024-02-28",
                },
                volume_avg: 1200,
                chart_from: "2023-12-01",
                chart_to: "2024-04-01",
              },
            ],
            video: {
              video_id: "vU3wG90nwd4",
              title: "Double Bottom Patterns Explained: Know Your Ws in Trading",
              channel: "Stopsavingcom",
            },
          }),
        } as Response);
      }
      if (url.startsWith("/api/symbols/AAA/bars")) {
        return Promise.resolve({
          ok: true,
          json: async () => [{ date: "2024-01-02", open: 10, high: 11, low: 9, close: 10, volume: 100 }],
        } as Response);
      }
      return Promise.reject(new Error(url));
    });
    vi.stubGlobal("fetch", fetchMock);

    renderLesson();
    expect(screen.getByRole("heading", { name: "Double bottom" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Favorite Double bottom" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View Double bottom matches" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "What it means" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Trend" })).toBeInTheDocument();
    expect(screen.getByText(/reversal/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "When to use it" })).toBeInTheDocument();
    expect(await screen.findByRole("article", { name: "AAA example" })).toBeInTheDocument();
    expect(screen.getByText(/closed above the neckline on 2024-02-28/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "AAA" })).toHaveAttribute("href", "/symbol/AAA");
    await waitFor(() => expect(screen.getByTestId("daily-chart")).toHaveTextContent("AAA"));
    const frame = screen.getByTitle("Double Bottom Patterns Explained: Know Your Ws in Trading");
    expect(frame).toHaveAttribute("src", "https://www.youtube.com/embed/vU3wG90nwd4");
  });

  it("switches the double bottom lesson to Vietnamese and keeps that choice", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo) => {
        const url = String(input);
        if (url === "/api/pattern-lessons/double_bottom") {
          return Promise.resolve({
            ok: true,
            json: async () => ({ pattern: "double_bottom", examples: [], video: null }),
          } as Response);
        }
        return Promise.reject(new Error(url));
      }),
    );

    const first = renderLesson();
    fireEvent.click(screen.getByRole("button", { name: "Chuyển sang tiếng Việt" }));
    expect(screen.getByRole("heading", { name: "Hai đáy" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Ý nghĩa" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Xu hướng" })).toBeInTheDocument();
    expect(screen.getByText(/đảo chiều/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Xem kết quả Hai đáy" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Yêu thích Hai đáy" })).toBeInTheDocument();
    first.unmount();

    renderLesson();
    expect(screen.getByRole("heading", { name: "Hai đáy" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Switch to English" })).toBeInTheDocument();
  });

  it("explains another pattern in English and Vietnamese", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo) => {
        const url = String(input);
        if (url === "/api/pattern-lessons/bull_flag") {
          return Promise.resolve({
            ok: true,
            json: async () => ({ pattern: "bull_flag", examples: [], video: null }),
          } as Response);
        }
        return Promise.reject(new Error(url));
      }),
    );

    renderLesson("bull_flag");
    expect(screen.getByRole("heading", { name: "Bull flag" })).toBeInTheDocument();
    expect(screen.getByText(/continuation of the rise/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Chuyển sang tiếng Việt" }));
    expect(screen.getByRole("heading", { name: "Cờ tăng" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Ý nghĩa" })).toBeInTheDocument();
    expect(screen.getByText(/tiếp diễn nhịp tăng/)).toBeInTheDocument();
  });

  it("favorites the lesson and keeps that choice for the catalog", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo) => {
        const url = String(input);
        if (url === "/api/pattern-lessons/double_bottom") {
          return Promise.resolve({
            ok: true,
            json: async () => ({ pattern: "double_bottom", examples: [], video: null }),
          } as Response);
        }
        return Promise.reject(new Error(url));
      }),
    );

    renderLesson();
    fireEvent.click(screen.getByRole("button", { name: "Favorite Double bottom" }));
    expect(screen.getByRole("button", { name: "Favorited Double bottom" })).toHaveAttribute("aria-pressed", "true");
    expect(JSON.parse(localStorage.getItem("finmon.pattern-favorites") ?? "[]")).toEqual(["double_bottom"]);
  });
});
