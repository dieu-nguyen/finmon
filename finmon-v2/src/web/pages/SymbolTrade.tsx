import { useEffect, useState } from "react";
import { api, type PaperAccount, type PaperFill } from "../api";
import { Banner, Button, Input, Segmented, formatDong } from "../design-system";

function formatPnl(n: number): string {
  if (n === 0) return formatDong(0);
  return `${n > 0 ? "+" : ""}${formatDong(n)}`;
}

function pnlClass(n: number): string {
  if (n > 0) return "pnl-up";
  if (n < 0) return "pnl-down";
  return "";
}

function formatFillTime(value: string): string {
  return value.replace("T", " ").slice(0, 16);
}

function sideLabel(side: string): string {
  if (side === "buy") return "Buy";
  if (side === "sell") return "Sell";
  return side;
}

function isBook(value: PaperAccount | null): value is PaperAccount {
  return value != null && Array.isArray(value.positions) && Array.isArray(value.fills);
}

export function SymbolTrade({ ticker, last }: { ticker: string; last: number | null }) {
  const [book, setBook] = useState<PaperAccount | null>(null);
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [quantity, setQuantity] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    setQuantity("");
    setErr(null);
    setBook(null);
    api
      .paper(`?ticker=${encodeURIComponent(ticker)}`, { signal: ctrl.signal })
      .then((next) => {
        if (!isBook(next)) {
          setErr("Failed to load paper book");
          return;
        }
        setBook(next);
        setErr(null);
      })
      .catch((error: unknown) => {
        if (error instanceof Error && error.name === "AbortError") return;
        setErr("Failed to load paper book");
      });
    return () => ctrl.abort();
  }, [ticker]);

  const fill = async () => {
    const qty = Number(quantity);
    if (!Number.isInteger(qty) || qty < 1) {
      setErr("Enter a whole-share quantity");
      return;
    }
    setBusy(true);
    try {
      const next = await api.paperOrder({ side, ticker, quantity: qty });
      setBook(next);
      setErr(null);
      setQuantity("");
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Fill failed");
    } finally {
      setBusy(false);
    }
  };

  const pos = book?.positions.find((row) => row.ticker === ticker) ?? null;
  const fills: PaperFill[] = book?.fills.filter((row) => row.ticker === ticker) ?? [];

  return (
    <section className="symbol-trade-dock" aria-label="Mock trade">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void fill();
        }}
      >
        {err ? <Banner kind="error">{err}</Banner> : null}
        <div className="symbol-trade-bar">
          <div className="symbol-trade-order">
            <Segmented
              label="Side"
              options={[
                { value: "buy", label: "Buy" },
                { value: "sell", label: "Sell" },
              ]}
              value={side}
              onChange={(value) => setSide(value === "sell" ? "sell" : "buy")}
            />
            <label className="symbol-trade-qty">
              Qty
              <Input
                placeholder="Shares"
                aria-label="Quantity"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                style={{ width: 88, fontVariantNumeric: "tabular-nums", textAlign: "right" }}
              />
            </label>
          </div>
          <div className="symbol-trade-facts">
            <span>
              Last <b>{formatDong(last)}</b>
            </span>
            <span>
              Cash <b>{book ? formatDong(book.cash) : "—"}</b>
            </span>
            <Button type="submit" disabled={busy}>
              Fill
            </Button>
          </div>
        </div>
      </form>
      <div className="symbol-trade-books">
        <div className="symbol-trade-table">
          <table>
            <thead>
              <tr>
                <th colSpan={6}>Position</th>
              </tr>
              <tr>
                <th>Ticker</th>
                <th className="num">Qty</th>
                <th className="num">Avg</th>
                <th className="num">Last</th>
                <th className="num">Value</th>
                <th className="num">P&L</th>
              </tr>
            </thead>
            <tbody>
              {pos ? (
                <tr>
                  <td className="ticker-cell">{pos.ticker}</td>
                  <td className="num">{formatDong(pos.quantity)}</td>
                  <td className="num">{formatDong(pos.avg_cost)}</td>
                  <td className="num">{formatDong(pos.last)}</td>
                  <td className="num">{formatDong(pos.market_value)}</td>
                  <td className={`num ${pnlClass(pos.unrealized_pnl)}`}>{formatPnl(pos.unrealized_pnl)}</td>
                </tr>
              ) : (
                <tr>
                  <td colSpan={6} className="symbol-trade-empty">
                    No lot in this name
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="symbol-trade-table">
          <table>
            <thead>
              <tr>
                <th colSpan={5}>Fills</th>
              </tr>
              <tr>
                <th>Time</th>
                <th>Side</th>
                <th className="num">Qty</th>
                <th className="num">Price</th>
                <th className="num">Realized</th>
              </tr>
            </thead>
            <tbody>
              {fills.length === 0 ? (
                <tr>
                  <td colSpan={5} className="symbol-trade-empty">
                    No fills
                  </td>
                </tr>
              ) : (
                fills.map((row) => (
                  <tr key={row.id}>
                    <td className="ticker-cell">{formatFillTime(row.created_at)}</td>
                    <td className={row.side === "buy" ? "pnl-up" : "pnl-down"}>{sideLabel(row.side)}</td>
                    <td className="num">{formatDong(row.quantity)}</td>
                    <td className="num">{formatDong(row.price)}</td>
                    <td className={`num ${pnlClass(row.realized_pnl)}`}>{formatPnl(row.realized_pnl)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
