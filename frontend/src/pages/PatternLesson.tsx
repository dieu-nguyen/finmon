import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, type Bar, type PatternExample, type PatternLesson as PatternLessonBody } from "../api";
import { DailyChart } from "../chart/DailyChart";
import { markFrom } from "../chart/patternMarks";
import { Banner, Button, EmptyState, PageLoading } from "../design-system";
import { PATTERN_GUIDE } from "../patterns/catalog";
import { PatternSchematic } from "../patterns/schematic";

function ExampleChart({ example }: { example: PatternExample }) {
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

  if (failed) return <EmptyState text={`No daily bars for ${example.ticker}`} />;
  if (bars === null) return <PageLoading />;
  if (bars.length === 0) return <EmptyState text={`No daily bars for ${example.ticker}`} />;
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

  useEffect(() => {
    if (!pattern) return;
    const ac = new AbortController();
    setLesson(null);
    setErr(null);
    api
      .patternLesson(pattern.id, { signal: ac.signal })
      .then((body) => setLesson(body))
      .catch(() => {
        if (!ac.signal.aborted) setErr("Could not load this lesson");
      });
    return () => ac.abort();
  }, [pattern]);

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
        setErr("Scan failed");
        setScanning(false);
      });
  }

  return (
    <div className="pattern-lesson">
      <p className="pattern-lesson-back">
        <Link to="/patterns">Patterns</Link>
      </p>
      <div className="page-head">
        <h1 className="page-title">{pattern.name}</h1>
      </div>
      {err ? <Banner kind="error">{err}</Banner> : null}
      <div className="pattern-lesson-intro">
        <PatternSchematic schematic={pattern.schematic} label={`${pattern.name} schematic`} />
        <div>
          <p>{pattern.shape}</p>
          <p className="pattern-read">
            <span className="pattern-read-kicker">How to read. </span>
            {pattern.reading}
          </p>
        </div>
      </div>
      {pattern.meaning ? (
        <section>
          <h2>What it means</h2>
          <p>{pattern.meaning}</p>
        </section>
      ) : null}
      {pattern.trend ? (
        <section>
          <h2>Trend</h2>
          <p>{pattern.trend}</p>
        </section>
      ) : null}
      {pattern.when ? (
        <section>
          <h2>When to use it</h2>
          <p>{pattern.when}</p>
        </section>
      ) : null}
      <section>
        <h2>History examples</h2>
        <p className="filter-note">Past matches from stored daily bars. Highest score first, then the average volume of the 3 sessions at that match.</p>
        {lesson === null && !err ? <PageLoading /> : null}
        {lesson && lesson.examples.length === 0 ? <EmptyState text="No history examples stored yet" /> : null}
        {lesson?.examples.map((example) => (
          <article key={`${example.ticker}-${example.window_end}`} className="pattern-example" aria-label={`${example.ticker} example`}>
            <div className="pattern-example-head">
              <a href={`/symbol/${example.ticker}`} target="_blank" rel="noreferrer">
                {example.ticker}
              </a>
              <span>{example.name}</span>
              <span>{example.state === "confirmed" ? "Confirmed" : "Forming"}</span>
              <span>
                {example.window_start} to {example.window_end}
              </span>
              <span>Score {example.score.toFixed(2)}</span>
            </div>
            <ExampleChart example={example} />
          </article>
        ))}
      </section>
      <section>
        <h2>Video</h2>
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
              {lesson.video.channel ? ` · ${lesson.video.channel}` : ""}. The video is from YouTube and can use different rules from this app.
            </p>
          </div>
        ) : lesson ? (
          <EmptyState text="No video chosen yet" />
        ) : null}
      </section>
      <div className="pattern-actions">
        <Button type="button" variant="primary" disabled={!pattern.scan || scanning} aria-label={`Scan ${pattern.name}`} onClick={scan}>
          {scanning ? "Scanning" : "Scan"}
        </Button>
      </div>
    </div>
  );
}
