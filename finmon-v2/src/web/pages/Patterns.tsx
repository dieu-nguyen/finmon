import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { Banner, Button, EmptyState, Input } from "../design-system";
import { readFavoriteIds, visiblePatterns, writeFavoriteIds, type PatternGuide } from "../patterns/catalog";
import { PatternLangToggle } from "../patterns/PatternLangToggle";
import { catalogCopy, readPatternLang, writePatternLang, type PatternLang } from "../patterns/patternLang";
import { PATTERN_VI } from "../patterns/patternVi";
import { PatternSchematic } from "../patterns/schematic";

export function Patterns() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [favorites, setFavorites] = useState<string[]>(() => readFavoriteIds());
  const [scanning, setScanning] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [lang, setLang] = useState<PatternLang>(() => readPatternLang());
  const copy = catalogCopy(lang);
  const visible = visiblePatterns(query, favorites, (pattern) => {
    const vi = lang === "vi" ? PATTERN_VI[pattern.id] : null;
    return `${pattern.name}\n${pattern.shape}\n${pattern.reading}\n${vi?.name ?? ""}\n${vi?.shape ?? ""}\n${vi?.reading ?? ""}`;
  });

  function changeLang(next: PatternLang) {
    writePatternLang(next);
    setLang(next);
  }

  function toggleFavorite(id: string) {
    setFavorites((current) => {
      const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
      writeFavoriteIds(next);
      return next;
    });
  }

  function scan(pattern: PatternGuide) {
    if (!pattern.scan || scanning) return;
    setScanning(pattern.id);
    setErr(null);
    // One call to the existing market scan. That API already sends the single Telegram message.
    api
      .runNamedScan({ patterns: [pattern.id], scope: "all", tickers: [] })
      .then(() => navigate("/scans"))
      .catch(() => {
        setErr(catalogCopy(lang).scanFailed);
        setScanning(null);
      });
  }

  return (
    <div>
      <div className="page-head">
        <h1 className="page-title">{copy.title}</h1>
        <PatternLangToggle lang={lang} onLang={changeLang} />
      </div>
      <p className="filter-note">{copy.note}</p>
      <div className="toolbar">
        <Input
          type="search"
          aria-label={copy.search}
          className="search-input"
          placeholder={copy.placeholder}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {err ? <Banner kind="error">{err}</Banner> : null}
      {visible.length === 0 ? <EmptyState text={copy.noMatch} /> : null}
      <div className="pattern-grid">
        {visible.map((pattern) => {
          const favorite = favorites.includes(pattern.id);
          const unavailable = !pattern.scan;
          const vi = lang === "vi" ? PATTERN_VI[pattern.id] : null;
          const name = vi?.name ?? pattern.name;
          return (
            <article key={pattern.id} className="pattern-card" aria-label={name}>
              <div className="pattern-card-top">
                <PatternSchematic schematic={pattern.schematic} label={copy.schematic(name)} />
                <div>
                  <h2>
                    <Link to={`/patterns/${pattern.id}`}>{name}</Link>
                  </h2>
                  <p className="pattern-rank">
                    <span className="pattern-rank-kicker">{copy.rank}</span>{" "}
                    <span className="pattern-rank-num">{pattern.rank}</span>
                  </p>
                  <p className="pattern-shape">{vi?.shape ?? pattern.shape}</p>
                </div>
              </div>
              <p className="pattern-read">
                <span className="pattern-read-kicker">{copy.howToRead}</span>
                {vi?.reading ?? pattern.reading}
              </p>
              <div className="pattern-actions">
                <Button
                  type="button"
                  variant={favorite ? "primary" : "ghost"}
                  aria-pressed={favorite}
                  aria-label={copy.favoriteLabel(name, favorite)}
                  onClick={() => toggleFavorite(pattern.id)}
                >
                  {favorite ? copy.favorited : copy.favorite}
                </Button>
                <div className="pattern-scan">
                  <Button
                    type="button"
                    variant={unavailable ? "ghost" : "primary"}
                    disabled={unavailable || scanning !== null}
                    aria-label={copy.scanLabel(name)}
                    aria-describedby={unavailable ? `${pattern.id}-scan-note` : undefined}
                    style={unavailable ? { color: "var(--text-muted)", background: "var(--bg)", borderColor: "var(--border)" } : undefined}
                    onClick={() => scan(pattern)}
                  >
                    {scanning === pattern.id ? copy.scanning : copy.scan}
                  </Button>
                  {unavailable ? (
                    <span className="pattern-scan-note" id={`${pattern.id}-scan-note`}>
                      {copy.unavailable}
                    </span>
                  ) : null}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
