import { useEffect, useState } from "react";
import { api, type PaperAccount } from "../api";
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
    api
      .paper(`?ticker=${encodeURIComponent(ticker)}`, { signal: ctrl.signal })
      .then((next) => {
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

  return (
    <form
      className="field-grid"
      onSubmit={(e) => {
        e.preventDefault();
        void fill();
      }}
    >
      {err ? <Banner kind="error">{err}</Banner> : null}
      <div className="symbol-trade-meta">
        <span>
          Cash <b className="ticker-cell">{book ? formatDong(book.cash) : "—"}</b>
        </span>
        <span>
          Last <b className="ticker-cell">{formatDong(last)}</b>
        </span>
      </div>
      {pos ? (
        <div className="symbol-trade-meta">
          <span>
            Qty <b className="ticker-cell">{formatDong(pos.quantity)}</b>
          </span>
          <span>
            P&L <b className={pnlClass(pos.unrealized_pnl)}>{formatPnl(pos.unrealized_pnl)}</b>
          </span>
        </div>
      ) : (
        <div className="symbol-trade-meta">
          <span>No lot in this name</span>
        </div>
      )}
      <label className="field">
        Side
        <Segmented
          label="Side"
          options={[
            { value: "buy", label: "Buy" },
            { value: "sell", label: "Sell" },
          ]}
          value={side}
          onChange={(value) => setSide(value === "sell" ? "sell" : "buy")}
        />
      </label>
      <label className="field">
        Quantity
        <Input
          placeholder="Shares"
          aria-label="Quantity"
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          style={{ fontFamily: "var(--font-num)", textAlign: "right" }}
        />
      </label>
      <Button type="submit" disabled={busy}>
        Fill
      </Button>
    </form>
  );
}
