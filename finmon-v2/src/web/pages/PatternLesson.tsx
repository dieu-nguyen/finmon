import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, type Bar, type PatternExample, type PatternLesson as PatternLessonBody } from "../api";
import { DailyChart } from "../chart/DailyChart";
import { markFrom } from "../chart/patternMarks";
import { Banner, Button, EmptyState, PageLoading, formatDong } from "../design-system";
import { PATTERN_GUIDE, readFavoriteIds, writeFavoriteIds } from "../patterns/catalog";
import { PATTERN_LESSONS } from "../patterns/lessons";
import { PatternLangToggle } from "../patterns/PatternLangToggle";
import { catalogCopy, lessonCopy, readPatternLang, writePatternLang, type PatternLang } from "../patterns/patternLang";
import { PATTERN_VI } from "../patterns/patternVi";
import { PatternSchematic } from "../patterns/schematic";

function pointOf(example: PatternExample, role: string, nth = 0) {
  const points = example.swings.points ?? [];
  return points.filter((point) => point.role === role)[nth] ?? null;
}

const ROLE_EN: Record<string, string> = {
  low: "low",
  high: "high",
  peak: "peak",
  trough: "trough",
  shoulder: "shoulder",
  head: "head",
};

const ROLE_VI: Record<string, string> = {
  low: "đáy",
  high: "đỉnh",
  peak: "đỉnh",
  trough: "đáy",
  shoulder: "vai",
  head: "đầu",
};

function exampleNote(example: PatternExample, lang: PatternLang, patternId: string): string | null {
  const vi = lang === "vi";
  const confirmedOn = typeof example.swings.confirmed_on === "string" ? example.swings.confirmed_on : null;
  if (patternId === "double_bottom" || patternId === "double_top") {
    const bottom = patternId === "double_bottom";
    const first = pointOf(example, bottom ? "low" : "high", 0);
    const mid = pointOf(example, bottom ? "peak" : "trough");
    const second = pointOf(example, bottom ? "low" : "high", 1);
    if (!first || !mid || !second) return null;
    const shape = vi
      ? bottom
        ? `Hai đáy là ${formatDong(first.price)} ngày ${first.date} và ${formatDong(second.price)} ngày ${second.date}. Đường cổ là đỉnh ${formatDong(mid.price)} ngày ${mid.date}.`
        : `Hai đỉnh là ${formatDong(first.price)} ngày ${first.date} và ${formatDong(second.price)} ngày ${second.date}. Đường cổ là đáy ${formatDong(mid.price)} ngày ${mid.date}.`
      : bottom
        ? `The two lows are ${formatDong(first.price)} on ${first.date} and ${formatDong(second.price)} on ${second.date}. The neckline is the peak at ${formatDong(mid.price)} on ${mid.date}.`
        : `The two highs are ${formatDong(first.price)} on ${first.date} and ${formatDong(second.price)} on ${second.date}. The neckline is the trough at ${formatDong(mid.price)} on ${mid.date}.`;
    if (example.state === "confirmed") {
      const when = confirmedOn ?? example.window_end;
      if (vi) {
        return bottom
          ? `${shape} Mẫu này đã xác nhận: giá đóng cửa trên đường cổ ngày ${when}. Biểu đồ gồm các phiên sau lần xác nhận đó.`
          : `${shape} Mẫu này đã xác nhận: giá đóng cửa dưới đường cổ ngày ${when}. Biểu đồ gồm các phiên sau lần xác nhận đó.`;
      }
      return bottom
        ? `${shape} This match is confirmed: price closed above the neckline on ${when}. The chart includes the sessions after that close.`
        : `${shape} This match is confirmed: price closed below the neckline on ${when}. The chart includes the sessions after that close.`;
    }
    if (vi) {
      return bottom
        ? `${shape} Mẫu này đang hình thành: đến ${example.window_end} cả hai đáy đã có và giá chưa đóng cửa trên đường cổ.`
        : `${shape} Mẫu này đang hình thành: đến ${example.window_end} cả hai đỉnh đã có và giá chưa đóng cửa dưới đường cổ.`;
    }
    return bottom
      ? `${shape} This match is forming: by ${example.window_end} both lows were in place and price had not closed above the neckline.`
      : `${shape} This match is forming: by ${example.window_end} both highs were in place and price had not closed below the neckline.`;
  }
  const points = example.swings.points ?? [];
  if (points.length === 0) return null;
  const labels = vi ? ROLE_VI : ROLE_EN;
  const marked = points
    .map((point) => {
      const role = labels[point.role ?? ""] ?? (vi ? "điểm" : "point");
      return vi ? `${role} ${formatDong(point.price)} ngày ${point.date}` : `${role} ${formatDong(point.price)} on ${point.date}`;
    })
    .join(vi ? ", " : ", ");
  const head = vi ? `Các điểm được đánh dấu: ${marked}.` : `The marked points are ${marked}.`;
  if (example.state === "confirmed") {
    const when = confirmedOn ?? example.window_end;
    return vi
      ? `${head} Mẫu này đã xác nhận: giá đóng cửa vượt biên ngày ${when}. Biểu đồ gồm các phiên sau lần xác nhận đó.`
      : `${head} This match is confirmed: price closed through the boundary on ${when}. The chart includes the sessions after that close.`;
  }
  return vi
    ? `${head} Mẫu này đang hình thành: đến ${example.window_end} hình đã có và giá chưa đóng cửa vượt biên.`
    : `${head} This match is forming: by ${example.window_end} the shape was in place and price had not closed through the boundary.`;
}

function ExampleChart({ example, empty }: { example: PatternExample; empty: string }) {
  const [bars, setBars] = useState<Bar[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const ac = new AbortController();
    setBars(null);
    setFailed(false);
    api
      .bars(example.ticker, { from: example.chart_from, to: example.chart_to }, { signal: ac.signal })
      .then((rows) => setBars(rows))
      .catch(() => {
        if (!ac.signal.aborted) setFailed(true);
      });
    return () => ac.abort();
  }, [example.ticker, example.chart_from, example.chart_to]);

  if (failed) return <EmptyState text={empty} />;
  if (bars === null) return <PageLoading />;
  if (bars.length === 0) return <EmptyState text={empty} />;
  return (
    <DailyChart
      ticker={example.ticker}
      bars={bars}
      indicatorIds={[]}
      onIndicator={() => undefined}
      drawings={[]}
      patternMark={markFrom(example.swings)}
      tool="pan"
      onTool={() => undefined}
      onDrawings={() => undefined}
      compact
    />
  );
}

export function PatternLesson() {
  const { patternId = "" } = useParams();
  const navigate = useNavigate();
  const pattern = PATTERN_GUIDE.find((row) => row.id === patternId);
  const [lesson, setLesson] = useState<PatternLessonBody | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [lang, setLang] = useState<PatternLang>(() => readPatternLang());
  const [favorites, setFavorites] = useState<string[]>(() => readFavoriteIds());
  const copy = lessonCopy(lang, patternId);
  const actions = catalogCopy(lang);
  const vi = lang === "vi" && pattern ? PATTERN_VI[pattern.id] ?? null : null;
  const lessonText = pattern ? PATTERN_LESSONS[pattern.id] : null;
  const name = vi?.name ?? pattern?.name ?? "";

  useEffect(() => {
    if (!pattern) return;
    const ac = new AbortController();
    setLesson(null);
    setErr(null);
    api
      .patternLesson(pattern.id, { signal: ac.signal })
      .then((body) => setLesson(body))
      .catch(() => {
        if (!ac.signal.aborted) setErr(lessonCopy(readPatternLang(), pattern.id).loadFailed);
      });
    return () => ac.abort();
  }, [pattern]);

  function changeLang(next: PatternLang) {
    writePatternLang(next);
    setLang(next);
  }

  if (!pattern) {
    return (
      <div>
        <p>
          <Link to="/patterns">Patterns</Link>
        </p>
        <EmptyState text="Unknown pattern" />
      </div>
    );
  }

  const patternIdSafe = pattern.id;
  const favorite = favorites.includes(patternIdSafe);

  function toggleFavorite() {
    setFavorites((current) => {
      const next = current.includes(patternIdSafe) ? current.filter((item) => item !== patternIdSafe) : [...current, patternIdSafe];
      writeFavoriteIds(next);
      return next;
    });
  }

  function scan() {
    if (!pattern?.scan || scanning) return;
    setScanning(true);
    setErr(null);
    api
      .runNamedScan({ patterns: [pattern.id], scope: "all", tickers: [] })
      .then(() => navigate("/scans"))
      .catch(() => {
        setErr(copy.scanFailed);
        setScanning(false);
      });
  }

  return (
    <div className="pattern-lesson">
      <div className="page-head">
        <p className="pattern-lesson-back">
          <Link to="/patterns">{copy.back}</Link>
        </p>
        <PatternLangToggle lang={lang} onLang={changeLang} />
      </div>
      <div className="pattern-lesson-title">
        <h1 className="page-title">{name}</h1>
        <div className="pattern-actions">
          <Button
            type="button"
            variant={favorite ? "primary" : "ghost"}
            aria-pressed={favorite}
            aria-label={actions.favoriteLabel(name, favorite)}
            onClick={toggleFavorite}
          >
            {favorite ? actions.favorited : actions.favorite}
          </Button>
          <Button type="button" variant="primary" disabled={!pattern.scan || scanning} aria-label={copy.scanLabel(name)} onClick={scan}>
            {scanning ? copy.scanning : copy.scan}
          </Button>
        </div>
      </div>
      {err ? <Banner kind="error">{err}</Banner> : null}
      <div className="pattern-lesson-intro">
        <PatternSchematic schematic={pattern.schematic} label={copy.schematic(name)} />
        <div>
          <p>{vi?.shape ?? pattern.shape}</p>
          <p className="pattern-read">
            <span className="pattern-read-kicker">{copy.howToRead}</span>
            {vi?.reading ?? pattern.reading}
          </p>
        </div>
      </div>
      {(vi?.meaning ?? lessonText?.meaning) ? (
        <section>
          <h2>{copy.meaning}</h2>
          <p>{vi?.meaning ?? lessonText?.meaning}</p>
        </section>
      ) : null}
      {(vi?.trend ?? lessonText?.trend) ? (
        <section>
          <h2>{copy.trend}</h2>
          <p>{vi?.trend ?? lessonText?.trend}</p>
        </section>
      ) : null}
      {(vi?.when ?? lessonText?.when) ? (
        <section>
          <h2>{copy.when}</h2>
          <p>{vi?.when ?? lessonText?.when}</p>
        </section>
      ) : null}
      <section>
        <h2>{copy.history}</h2>
        <p className="filter-note">{copy.historyNote}</p>
        {lesson === null && !err ? <PageLoading /> : null}
        {lesson && lesson.examples.length === 0 ? <EmptyState text={copy.noExamples} /> : null}
        {lesson?.examples.map((example) => (
          <article key={`${example.ticker}-${example.window_end}`} className="pattern-example" aria-label={copy.example(example.ticker)}>
            <div className="pattern-example-head">
              <a href={`/symbol/${example.ticker}`} target="_blank" rel="noreferrer">
                {example.ticker}
              </a>
              <span>{example.name}</span>
              <span>{example.state === "confirmed" ? copy.confirmed : copy.forming}</span>
              <span>
                {example.window_start} {copy.to} {example.window_end}
              </span>
              <span>
                {copy.score} {example.score.toFixed(2)}
              </span>
            </div>
            {exampleNote(example, lang, pattern.id) ? <p className="pattern-example-note">{exampleNote(example, lang, pattern.id)}</p> : null}
            <ExampleChart example={example} empty={copy.noBars(example.ticker)} />
          </article>
        ))}
      </section>
      <section>
        <h2>{copy.video}</h2>
        {lesson?.video ? (
          <div className="pattern-video">
            <iframe
              title={lesson.video.title}
              src={`https://www.youtube.com/embed/${lesson.video.video_id}`}
              allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
            <p className="filter-note">
              {lesson.video.title}
              {lesson.video.channel ? ` · ${lesson.video.channel}` : ""}. {copy.videoNote}
            </p>
          </div>
        ) : lesson ? (
          <EmptyState text={copy.noVideo} />
        ) : null}
      </section>
    </div>
  );
}
