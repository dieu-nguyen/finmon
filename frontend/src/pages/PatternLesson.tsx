import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, type Bar, type PatternExample, type PatternLesson as PatternLessonBody } from "../api";
import { DailyChart } from "../chart/DailyChart";
import { markFrom } from "../chart/patternMarks";
import { Banner, Button, EmptyState, PageLoading, formatDong } from "../design-system";
import { PATTERN_GUIDE } from "../patterns/catalog";
import { PatternLangToggle } from "../patterns/PatternLangToggle";
import {
  DOUBLE_BOTTOM_VI,
  lessonCopy,
  readPatternLang,
  writePatternLang,
  type PatternLang,
} from "../patterns/patternLang";
import { PatternSchematic } from "../patterns/schematic";

function pointOf(example: PatternExample, role: string, nth = 0) {
  const points = example.swings.points ?? [];
  return points.filter((point) => point.role === role)[nth] ?? null;
}

function exampleNote(example: PatternExample, lang: PatternLang, patternId: string): string | null {
  if (patternId !== "double_bottom") return null;
  const first = pointOf(example, "low", 0);
  const peak = pointOf(example, "peak");
  const second = pointOf(example, "low", 1);
  if (!first || !peak || !second) return null;
  const confirmedOn = typeof example.swings.confirmed_on === "string" ? example.swings.confirmed_on : null;
  const vi = lang === "vi";
  const lows = vi
    ? `Hai đáy là ${formatDong(first.price)} ngày ${first.date} và ${formatDong(second.price)} ngày ${second.date}. Đường cổ là đỉnh ${formatDong(peak.price)} ngày ${peak.date}.`
    : `The two lows are ${formatDong(first.price)} on ${first.date} and ${formatDong(second.price)} on ${second.date}. The neckline is the peak at ${formatDong(peak.price)} on ${peak.date}.`;
  if (example.state === "confirmed") {
    const when = confirmedOn ?? example.window_end;
    return vi
      ? `${lows} Mẫu này đã xác nhận: giá đóng cửa trên đường cổ ngày ${when}. Biểu đồ gồm các phiên sau lần xác nhận đó.`
      : `${lows} This match is confirmed: price closed above the neckline on ${when}. The chart includes the sessions after that close.`;
  }
  return vi
    ? `${lows} Mẫu này đang hình thành: đến ${example.window_end} cả hai đáy đã có và giá chưa đóng cửa trên đường cổ.`
    : `${lows} This match is forming: by ${example.window_end} both lows were in place and price had not closed above the neckline.`;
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
  const copy = lessonCopy(lang, patternId);
  const vi = lang === "vi" && pattern?.id === "double_bottom" ? DOUBLE_BOTTOM_VI : null;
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
      <h1 className="page-title">{name}</h1>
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
      {(vi?.meaning ?? pattern.meaning) ? (
        <section>
          <h2>{copy.meaning}</h2>
          <p>{vi?.meaning ?? pattern.meaning}</p>
        </section>
      ) : null}
      {(vi?.trend ?? pattern.trend) ? (
        <section>
          <h2>{copy.trend}</h2>
          <p>{vi?.trend ?? pattern.trend}</p>
        </section>
      ) : null}
      {(vi?.when ?? pattern.when) ? (
        <section>
          <h2>{copy.when}</h2>
          <p>{vi?.when ?? pattern.when}</p>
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
      <div className="pattern-actions">
        <Button type="button" variant="primary" disabled={!pattern.scan || scanning} aria-label={copy.scanLabel(name)} onClick={scan}>
          {scanning ? copy.scanning : copy.scan}
        </Button>
      </div>
    </div>
  );
}
