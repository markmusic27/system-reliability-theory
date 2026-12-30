"use client";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useMemo,
  useSyncExternalStore,
  Fragment,
} from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { saveRecord, useCourse } from "@/lib/progress";
import { QUIZ_MINUTES, QUIZ_SESSION_QUESTION_COUNT } from "@/lib/quiz-session";
import type { Chapter, Lesson, LabState } from "@/lib/types";
import { covers } from "@/lib/covers";
import { labs } from "@/labs";
import Markdown from "./Markdown";
import s from "./Reader.module.css";

// The editor loads with the notes, so lessons stay light for readers who never open them.
const loadEditor = () => import("./NotesEditor");
const NotesEditor = dynamic(loadEditor, { ssr: false });

type Props = { chapter: Chapter; lesson: Lesson };
const blank: LabState = {};
const noop = () => () => {};
function readBack() {
  const source = new URLSearchParams(location.search).get("back");
  return source && /^\/(?:review|chapter\/\d\d\/quiz)(?:#q-\d+)?$/.test(source) ? source : "";
}
function scrollToBlock(id: string) {
  document.getElementById(id)?.scrollIntoView({ block: "start" });
}

export default function Reader({ chapter: c, lesson }: Props) {
  const { ready, data } = useCourse();
  const router = useRouter();
  const rec = data.records[c.id] ?? {};
  const quiz = "/chapter/" + c.nn + "/quiz";
  const graded = data.attempts[c.id]?.some((a) => a.submitted);
  const [active, setActive] = useState("case");
  const [notes, setNotes] = useState(false);
  const [width, setWidth] = useState(370);
  const [revision, setRevision] = useState(0);
  const returnTo = useSyncExternalStore(noop, readBack, () => "");
  const [showSource, setShowSource] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const caretKey = "reliability.caret." + c.id;
  const restored = useRef(false);
  const held = useRef<{ node: Element; top: number } | null>(null);
  const article = useRef<HTMLElement>(null);
  const Lab = labs[c.nn];
  const cover = covers[c.nn];
  const nav = useMemo(
    () => [
      { id: "case", title: "The incident" },
      ...lesson.sections.flatMap((sec) => [
        { id: sec.id, title: sec.title },
        ...(sec.id === lesson.labAfter ? [{ id: "experiment", title: c.lab }] : []),
      ]),
      { id: "decision", title: "Your decision" },
    ],
    [lesson, c.lab],
  );

  useEffect(() => {
    if (!ready || restored.current) return;
    restored.current = true;
    const hash = location.hash.slice(1);
    const target = hash || (rec.done || rec.block === "case" ? "" : rec.block);
    const source = readBack();
    saveRecord(c.id, { opened: true }, !source);
    if (target && document.getElementById(target)) {
      const restore = () => scrollToBlock(target);
      requestAnimationFrame(restore);
      if (document.fonts.status === "loading")
        void document.fonts.ready.then(() => {
          if (article.current) restore();
        });
    }
  }, [c, ready, rec.done, rec.block]);

  useEffect(() => {
    if (!ready) return;
    let frame = 0;
    function track() {
      frame = 0;
      const hits = nav.filter(
        (b) => (document.getElementById(b.id)?.getBoundingClientRect().top ?? Infinity) < 160,
      );
      const last = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 8;
      const block = last ? "decision" : (hits.at(-1)?.id ?? "case");
      setActive(block);
      // The address changes before this page unmounts, and a review visit isn't progress.
      if (
        location.pathname !== "/chapter/" + c.nn ||
        new URLSearchParams(location.search).has("back")
      )
        return;
      saveRecord(c.id, { block });
      // Past the linked section, a reload should return to the saved place.
      const linked = location.hash.slice(1);
      if (linked && document.getElementById(linked)?.closest("section")?.id !== block)
        history.replaceState(null, "", location.pathname + location.search);
    }
    function onScroll() {
      if (!frame) frame = requestAnimationFrame(track);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [nav, c.id, c.nn, ready]);
  // The column reflows beside the sheet, so hold the line being read in place.
  function holdPlace() {
    const node = [
      ...(article.current?.querySelectorAll("h1,h2,h3,p,li,tr,svg,textarea") ?? []),
    ].find((x) => x.getBoundingClientRect().bottom > 130);
    held.current = node ? { node, top: node.getBoundingClientRect().top } : null;
  }
  useLayoutEffect(() => {
    if (held.current)
      window.scrollBy(0, held.current.node.getBoundingClientRect().top - held.current.top);
    held.current = null;
  }, [notes]);
  function openNotes() {
    holdPlace();
    setNotes(true);
  }
  // Focus would otherwise fall back to the top of the page with the sheet.
  function closeNotes() {
    holdPlace();
    setNotes(false);
    toggleRef.current?.focus({ preventScroll: true });
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (e.altKey || e.metaKey || e.ctrlKey) return;
      // The editor marks every Escape as handled, so one typed in the notes still closes them.
      if (
        e.key === "Escape" &&
        notes &&
        (!e.defaultPrevented || (e.target as Element)?.closest?.("#notes"))
      ) {
        closeNotes();
        return;
      }
      if (e.defaultPrevented) return;
      if (
        (e.target as HTMLElement)?.closest(
          'input,select,textarea,button[role="slider"],[contenteditable="true"]',
        )
      )
        return;
      if (e.key.toLowerCase() === "n" && !e.repeat) {
        e.preventDefault();
        if (notes) closeNotes();
        else openNotes();
      }
    }
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  });
  // The column beside it keeps at least 420px, as the stylesheet does.
  const setNoteSize = (n: number) =>
    setWidth(Math.max(295, Math.min(530, window.innerWidth - 420, n)));
  const toggle = () => (notes ? closeNotes() : openNotes());
  function finish() {
    saveRecord(c.id, { done: true, opened: true, block: "decision" }, true);
    router.push(quiz);
  }
  const contents = (
    <>
      <div className={s.links}>
        {nav.map((node, i) => (
          <a
            key={node.id}
            href={"#" + node.id}
            aria-current={active === node.id ? "location" : undefined}
            onClick={(e) => {
              const details = e.currentTarget.closest("details");
              if (details) details.open = false;
            }}
          >
            <span>
              {node.id === "experiment"
                ? "↳"
                : String(nav.slice(0, i + 1).filter((x) => x.id !== "experiment").length).padStart(
                    2,
                    "0",
                  )}
            </span>
            {node.title}
          </a>
        ))}
      </div>
      <Link className={s.quizLink} href={quiz}>
        {graded ? "View checked quiz" : "Chapter quiz"} <span>→</span>
      </Link>
      <button
        type="button"
        className={s.sourceLink}
        onClick={() => {
          setShowSource(true);
          requestAnimationFrame(() => scrollToBlock("source"));
        }}
      >
        Source & references
      </button>
    </>
  );
  return (
    <main
      className={s.shell}
      data-notes={notes || undefined}
      style={{ "--notes-width": width + "px" } as React.CSSProperties}
    >
      <div className={s.top}>
        <div className={s.topInner}>
          <Link className={s.back} href={returnTo || "/"}>
            ← {returnTo ? "Back to quiz" : "Syllabus"}
          </Link>
          <span className={s.divider} />
          <span className={s.chapter}>Ch. {c.nn}</span>
          <span className={s.topic}>{c.topic}</span>
          <button
            ref={toggleRef}
            type="button"
            aria-expanded={notes}
            aria-controls="notes"
            onClick={toggle}
            onPointerEnter={loadEditor}
            onFocus={loadEditor}
            className={"ui-button quiet " + s.toggle}
          >
            <svg
              viewBox="0 0 20 20"
              width="15"
              height="15"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              aria-hidden="true"
            >
              <rect x="3" y="2" width="14" height="16" />
              <path d="M6 6h8M6 10h8M6 14h4" />
            </svg>
            Notes <kbd>N</kbd>
          </button>
        </div>
      </div>
      <header className={s.cover}>
        <div
          className={s.photo}
          aria-hidden="true"
          style={
            cover && {
              backgroundImage: `url("/photographs/chapters/${c.nn}.jpg")`,
              backgroundPosition: cover.focus,
              filter: cover.dim ? `brightness(${cover.dim})` : undefined,
            }
          }
        />
        <p className={s.coverMeta}>
          Chapter {c.nn} / 16<span aria-hidden="true"> · </span>
          <span>
            {c.minutes - QUIZ_MINUTES} min lesson, {QUIZ_MINUTES} min quiz
          </span>
        </p>
        <h1>{c.title}</h1>
      </header>
      <div className={s.layout}>
        <aside className={s.rail}>
          <nav aria-label="In this chapter">
            <div className="kicker">In this chapter</div>
            {contents}
          </nav>
        </aside>
        <article ref={article} className={s.article}>
          <details className={s.mobile}>
            <summary>In this chapter</summary>
            <nav aria-label="Sections">{contents}</nav>
          </details>
          <section id="case" className={s.case}>
            <div className={s.hook}>
              <Markdown>{lesson.hook}</Markdown>
            </div>
            <div className={s.prediction}>
              <label htmlFor="prediction" className="kicker">
                Your first call
              </label>
              <div id="prediction-prompt">
                <Markdown>{lesson.prediction}</Markdown>
              </div>
              <textarea
                id="prediction"
                aria-describedby="prediction-prompt"
                rows={2}
                placeholder="What do you expect, and why?"
                value={rec.prediction ?? ""}
                disabled={!ready}
                onChange={(e) => saveRecord(c.id, { prediction: e.target.value })}
              />
            </div>
          </section>
          {lesson.sections.map((sec) => (
            <Fragment key={sec.id}>
              <section id={sec.id} className={s.section}>
                <h2>
                  <a href={"#" + sec.id}>{sec.title}</a>
                </h2>
                <Markdown>{sec.body}</Markdown>
                {sec.math && (
                  <details className={s.math}>
                    <summary>Show the math</summary>
                    <Markdown>{sec.math}</Markdown>
                  </details>
                )}
                {sec.practice?.map((item, _, all) => {
                  const id = sec.id + "-" + item.id;
                  const kind = all.filter((x) => !x.optional === !item.optional);
                  return (
                    <div
                      key={item.id}
                      id={id}
                      role="group"
                      aria-labelledby={id + "-label"}
                      className={s.practice}
                      data-optional={item.optional || undefined}
                    >
                      <div id={id + "-label"} className="kicker">
                        {item.optional ? "Optional practice" : "Work it yourself"}
                        {kind.length > 1 && ` · ${kind.indexOf(item) + 1} of ${kind.length}`}
                      </div>
                      <Markdown>{item.prompt}</Markdown>
                      <details>
                        <summary>Show a worked solution</summary>
                        <Markdown>{item.solution}</Markdown>
                      </details>
                    </div>
                  );
                })}
              </section>
              {lesson.labAfter === sec.id && (
                <section id="experiment" className={s.experiment}>
                  <div className={s.labHead}>
                    <div>
                      <div className="kicker">Experiment {c.nn} · Simulated</div>
                      <h2>{c.lab}</h2>
                    </div>
                    <button
                      type="button"
                      className="ui-button quiet"
                      onClick={() => {
                        saveRecord(c.id, { lab: {} });
                        setRevision((x) => x + 1);
                      }}
                    >
                      ↺ Reset
                    </button>
                  </div>
                  {rec.prediction?.trim() && (
                    <details className={s.forecast}>
                      <summary>Revisit your prediction</summary>
                      <p>{rec.prediction}</p>
                    </details>
                  )}
                  <div className="lab">
                    {ready ? (
                      <Lab
                        key={revision}
                        value={rec.lab ?? blank}
                        onChange={(patch) => saveRecord(c.id, { lab: { ...rec.lab, ...patch } })}
                      />
                    ) : (
                      <div className={s.loading}>Preparing experiment…</div>
                    )}
                  </div>
                  <div className={s.debrief}>
                    <Markdown>{lesson.debrief}</Markdown>
                  </div>
                </section>
              )}
              {lesson.pauseAfter === sec.id && (
                <p className={s.pause}>
                  <span>A good place to stop.{!rec.done && " Your place is saved."}</span>
                </p>
              )}
            </Fragment>
          ))}
          <section id="decision" className={s.decision}>
            <div className="kicker">Field notebook · Chapter {c.nn}</div>
            <h2>{c.nn === "16" ? "Defend your recommendation" : "Your decision"}</h2>
            <div id="decision-prompt">
              <Markdown>{lesson.decision}</Markdown>
            </div>
            <textarea
              aria-label="Your decision"
              aria-describedby="decision-prompt"
              value={rec.decision ?? ""}
              onChange={(e) => saveRecord(c.id, { decision: e.target.value })}
              disabled={!ready}
              placeholder="What would you do next? What evidence would change your mind?"
              rows={c.nn === "16" ? 9 : 4}
            />
            <div className={s.decisionTools}>
              <button
                className="ui-link"
                disabled={!ready}
                aria-expanded={!!rec.modelVisible}
                onClick={() => saveRecord(c.id, { modelVisible: !rec.modelVisible })}
              >
                {rec.modelVisible ? "Hide worked answer ↑" : "Compare with a worked answer ↓"}
              </button>
              <span className="detail">Private · saved locally</span>
            </div>
            {rec.modelVisible && (
              <div className={s.model}>
                <Markdown>{lesson.modelAnswer}</Markdown>
              </div>
            )}
          </section>
          <div className={s.finish}>
            <div>
              <div className="kicker">{graded ? "Checked" : "Next activity"}</div>
              <strong>Chapter {c.nn} quiz</strong>
              <p className="detail">
                {QUIZ_SESSION_QUESTION_COUNT} questions · about {QUIZ_MINUTES} minutes
              </p>
            </div>
            <button className="ui-button" disabled={!ready} onClick={finish}>
              {rec.done ? (graded ? "See results" : "Go to quiz") : "Finish lesson & take quiz"} →
            </button>
          </div>
          <details
            className={s.source}
            id="source"
            open={showSource}
            onToggle={(e) => setShowSource(e.currentTarget.open)}
          >
            <summary>Source & references</summary>
            {cover && (
              <p>
                Cover:{" "}
                <a href={cover.href} target="_blank" rel="noreferrer">
                  {cover.title}
                </a>
                . {cover.credit}.
              </p>
            )}
            <p>
              Rausand, Barros & Høyland, <i>System Reliability Theory</i>, 3rd ed. · Chapter{" "}
              {c.number}, {c.sourceTitle}, pp. {c.range.join("–")}. The cases and data here are
              fictional.
            </p>
            {lesson.sections.map((sec) => (
              <div key={sec.id}>
                <a href={"#" + sec.id}>{sec.title}</a> ·{" "}
                {sec.refs.map((ref) => "§" + ref.replace(/^§\s*/, "")).join(", ")}
              </div>
            ))}
          </details>
        </article>
      </div>
      {notes && (
        <aside id="notes" aria-labelledby="notes-title" className={s.sheet}>
          <div
            role="separator"
            tabIndex={0}
            aria-label="Notes width"
            aria-valuemin={295}
            aria-valuemax={530}
            aria-valuenow={width}
            aria-orientation="vertical"
            className={s.resize}
            onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                setNoteSize(window.innerWidth - e.clientX);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                e.preventDefault();
                setNoteSize(width + (e.key === "ArrowLeft" ? 15 : -15));
              }
            }}
          />
          <h2 id="notes-title">Chapter {Number(c.nn)} Notes</h2>
          {/* The editor keeps the caret where it was left, in session storage under caretKey, and puts it back on opening. */}
          <NotesEditor
            value={rec.note ?? ""}
            ready={ready}
            caretKey={caretKey}
            labelledBy="notes-title"
            onChange={(note) => saveRecord(c.id, { note })}
            placeholder="Keep a question or a design idea here…"
          />
        </aside>
      )}
    </main>
  );
}
