import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, type SymbolRow } from "../api";

export function HeaderSearch() {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SymbolRow[]>([]);
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const root = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const query = q.trim();
    if (!query) {
      setHits([]);
      setOpen(false);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ type: "all", limit: "8", q: query });
      api
        .symbols(`?${params.toString()}`, { signal: ctrl.signal })
        .then((page) => {
          setHits(page.items);
          setOpen(true);
        })
        .catch((error: unknown) => {
          if (error instanceof Error && error.name === "AbortError") return;
          setHits([]);
          setOpen(true);
        });
    }, 200);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [q]);

  useEffect(() => {
    const onPointer = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, []);

  function go(ticker: string) {
    setQ("");
    setHits([]);
    setOpen(false);
    nav(`/symbol/${ticker}`);
  }

  function lookUp(event: FormEvent) {
    event.preventDefault();
    if (hits[0]) {
      go(hits[0].ticker);
      return;
    }
    const query = q.trim();
    if (/^[A-Za-z0-9]{2,10}$/.test(query)) go(query.toUpperCase());
  }

  return (
    <form className="header-search" ref={root} onSubmit={lookUp}>
      <input
        className="header-search-input"
        placeholder="VCB, SSI, VHM"
        aria-label="Find a ticker"
        value={q}
        role="searchbox"
        onChange={(event) => setQ(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
        }}
      />
      <button type="submit" className="header-search-go" aria-label="Look up">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
          <circle cx="7" cy="7" r="4.2" />
          <path d="M10.2 10.2 13.2 13.2" />
        </svg>
      </button>
      {open ? (
        <ul className="header-search-list" role="listbox" aria-label="Symbols">
          {hits.length === 0 ? (
            <li className="header-search-empty">No symbols</li>
          ) : (
            hits.map((hit) => (
              <li key={hit.ticker}>
                <button type="button" role="option" className="header-search-hit" onClick={() => go(hit.ticker)}>
                  <span className="ticker-cell">{hit.ticker}</span>
                  <span className="header-search-name">{hit.name}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </form>
  );
}
