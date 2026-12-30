"use client";

import Link from "next/link";
import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, KeyboardEvent } from "react";

import { noteForReading } from "@/lib/math";
import { empty, formatDay } from "@/lib/plan";
import { parseStudy, replaceStudy, useCourse } from "@/lib/progress";
import type { ChapterRecord, StudyData } from "@/lib/types";

import styles from "./Library.module.css";
import Markdown from "./Markdown";

export type LibrarySection = { id: string; title: string; refs: string[] };
export type LibraryGroup = { name: string; chapters: string[] };
export type LibraryTerm = {
  term: string;
  short: string;
  definition: string;
  nn: string;
  href: string;
};

type Props = {
  groups: LibraryGroup[];
  sections: Record<string, LibrarySection[]>;
  terms: LibraryTerm[];
};
type Course = ReturnType<typeof useCourse>;
type Chapter = Course["chapters"][number];

const STORAGE_KEY = "reliability.study.v1";

const NAV = [
  { id: "chapters", title: "Chapters" },
  { id: "notebook", title: "Notebook" },
  { id: "glossary", title: "Glossary" },
  { id: "source", title: "Source" },
  { id: "backup", title: "Backup" },
] as const;

const ENTRIES = [
  { key: "prediction", title: "Prediction", anchor: "#case" },
  { key: "decision", title: "Decision", anchor: "#decision" },
  { key: "note", title: "Notes", anchor: "" },
] as const;

function plural(count: number, noun: string) {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function savedEntries(record: ChapterRecord | undefined) {
  return ENTRIES.flatMap((entry) => {
    const text = record?.[entry.key]?.trim();
    return text ? [{ ...entry, text }] : [];
  });
}

function download(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---- Section nav ---- */

function SectionNav() {
  const [active, setActive] = useState<string>(NAV[0].id);

  useEffect(() => {
    let frame = 0;
    function track() {
      frame = 0;
      const page = document.documentElement;
      const atEnd =
        window.scrollY > 0 && window.scrollY + window.innerHeight >= page.scrollHeight - 8;
      const passed = NAV.filter(
        ({ id }) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) < 180,
      );
      setActive(atEnd ? NAV[NAV.length - 1].id : (passed.at(-1)?.id ?? NAV[0].id));
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(track);
    }
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  return (
    <nav className={styles.nav} aria-label="On this page">
      <div className={styles.navRail}>
        {NAV.map(({ id, title }) => (
          <a key={id} href={`#${id}`} aria-current={active === id ? "location" : undefined}>
            {title}
          </a>
        ))}
      </div>
    </nav>
  );
}

/* ---- Chapters ---- */

function ChapterRow({
  chapter,
  date,
  ready,
  sections,
  open,
  onToggle,
}: {
  chapter: Chapter;
  date: string;
  ready: boolean;
  sections: LibrarySection[];
  open: boolean;
  onToggle: () => void;
}) {
  const href = `/chapter/${chapter.nn}`;
  const listId = `sections-${chapter.nn}`;
  const lesson = chapter.done ? "Done" : chapter.started ? "In progress" : "Not started";
  const quiz = chapter.quizDone ? "Checked" : chapter.quizStarted ? "In progress" : "Not started";

  return (
    <li className={styles.chapter}>
      <div className={styles.chapterRow}>
        <span className={styles.number}>{chapter.nn}</span>
        <div className={styles.chapterText}>
          <h4>
            <Link href={href}>{chapter.title}</Link>
          </h4>
          <p>{chapter.topic}</p>
        </div>
        <dl className={styles.facts}>
          <div>
            <dt>Date</dt>
            <dd>{formatDay(date)}</dd>
          </div>
          <div data-done={(ready && chapter.done) || undefined}>
            <dt>Lesson</dt>
            <dd>{ready ? lesson : "–"}</dd>
          </div>
          <div data-done={(ready && chapter.quizDone) || undefined}>
            <dt>Quiz</dt>
            <dd>
              <Link
                href={`${href}/quiz`}
                aria-label={`Chapter ${chapter.nn} quiz: ${ready ? quiz : "loading"}`}
              >
                {ready ? quiz : "–"}
              </Link>
            </dd>
          </div>
          <div>
            <dt>Best</dt>
            <dd>{ready && chapter.best ? `${chapter.best.score}/${chapter.best.total}` : "–"}</dd>
          </div>
        </dl>
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={open}
          aria-controls={listId}
          aria-label={`Sections of chapter ${chapter.nn}`}
          onClick={onToggle}
        >
          Sections <span aria-hidden="true">{open ? "−" : "+"}</span>
        </button>
      </div>
      <div id={listId} className={styles.sections} hidden={!open}>
        {sections.length ? (
          <ol>
            {sections.map((section) => (
              <li key={section.id}>
                <Link href={`${href}#${section.id}`}>{section.title}</Link>
                {section.refs.length ? (
                  <span className={styles.refs}>
                    {section.refs.map((ref) => `§${ref.replace(/^§\s*/, "")}`).join(", ")}
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="detail">This lesson has no sections yet.</p>
        )}
      </div>
    </li>
  );
}

function Chapters({ course, groups, sections }: { course: Course } & Omit<Props, "terms">) {
  const { chapters, days, ready } = course;
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const allOpen = open.size === chapters.length;
  const byId = new Map(chapters.map((chapter) => [chapter.id, chapter]));
  // The home page moves unfinished work forward, so show the same day here.
  const dates = new Map(days.flatMap((day) => day.chapters.map((id) => [id, day.date] as const)));

  function toggle(id: string) {
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  return (
    <section id="chapters" className={styles.section} aria-labelledby="chapters-title">
      <div className={styles.sectionHead}>
        <h2 id="chapters-title">Chapters</h2>
        <button
          type="button"
          className="ui-link"
          onClick={() => setOpen(allOpen ? new Set() : new Set(chapters.map(({ id }) => id)))}
        >
          {allOpen ? "Hide all sections" : "Show all sections"}
        </button>
      </div>
      {groups.map((group) => (
        <div key={group.name} className={styles.group}>
          <h3 className="kicker">{group.name}</h3>
          <ul className={styles.chapters}>
            {group.chapters.map((id) => {
              const chapter = byId.get(id);
              return chapter ? (
                <ChapterRow
                  key={id}
                  chapter={chapter}
                  date={dates.get(id) ?? chapter.date}
                  ready={ready}
                  sections={sections[id] ?? []}
                  open={open.has(id)}
                  onToggle={() => toggle(id)}
                />
              ) : null;
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}

/* ---- Notebook ---- */

function Notebook({ course }: { course: Course }) {
  const { chapters, data, ready, today } = course;
  const pages = chapters.flatMap((chapter) => {
    const entries = savedEntries(data.records[chapter.id]);
    return entries.length ? [{ chapter, entries }] : [];
  });

  function exportNotes() {
    const body = pages.map(({ chapter, entries }) =>
      [
        `## ${chapter.nn} · ${chapter.title}`,
        ...entries.map((entry) => `### ${entry.title}\n\n${entry.text}`),
      ].join("\n\n"),
    );
    download(
      `reliability-notes-${today}.md`,
      "text/markdown;charset=utf-8",
      `${["# System Reliability Theory notebook", ...body].join("\n\n")}\n`,
    );
  }

  return (
    <section id="notebook" className={styles.section} aria-labelledby="notebook-title">
      <div className={styles.sectionHead}>
        <h2 id="notebook-title">Notebook</h2>
        <button
          type="button"
          className="ui-button quiet"
          disabled={!ready || !pages.length}
          onClick={exportNotes}
        >
          Export notes
        </button>
      </div>
      {!ready ? (
        <p className={styles.empty}>Loading your notes…</p>
      ) : pages.length ? (
        pages.map(({ chapter, entries }) => (
          <article key={chapter.id} className={styles.page} aria-labelledby={`notes-${chapter.nn}`}>
            <h3 id={`notes-${chapter.nn}`}>
              <span className={styles.number}>{chapter.nn}</span>
              <Link href={`/chapter/${chapter.nn}`}>{chapter.title}</Link>
            </h3>
            <div className={styles.entries}>
              {entries.map((entry) => (
                <div key={entry.key} className={styles.entry}>
                  <h4 className="kicker">
                    <Link href={`/chapter/${chapter.nn}${entry.anchor}`}>{entry.title}</Link>
                  </h4>
                  {/* Chapter notes are written in Markdown; predictions and decisions are plain text. */}
                  {entry.key === "note" ? (
                    <div className={styles.note}>
                      <Markdown>{noteForReading(entry.text)}</Markdown>
                    </div>
                  ) : (
                    <p>{entry.text}</p>
                  )}
                </div>
              ))}
            </div>
          </article>
        ))
      ) : (
        <p className={styles.empty}>
          Nothing saved yet. Your predictions, decisions and chapter notes will collect here.
        </p>
      )}
    </section>
  );
}

/* ---- Glossary ---- */

function normalize(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Words match from their start. In a phrase, a lone letter such as the P in "P-F" is a whole word. */
function hasWords(text: string, words: string[]) {
  return words.every((word) =>
    ` ${text} `.includes(word.length === 1 && words.length > 1 ? ` ${word} ` : ` ${word}`),
  );
}

/** Matches in the name come before matches in the definition. */
function searchTerms(index: { item: LibraryTerm; name: string; text: string }[], query: string) {
  const search = normalize(query);
  if (!search) return index.map(({ item }) => item);
  const words = search.split(" ");
  return index
    .flatMap(({ item, name, text }) => {
      if (!hasWords(text, words)) return [];
      const short = normalize(item.short);
      const rank =
        short === search || name === search
          ? 0
          : name.startsWith(search)
            ? 1
            : hasWords(`${name} ${short}`, words)
              ? 2
              : 3;
      return { item, rank };
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ item }) => item);
}

const Term = memo(function Term({ item }: { item: LibraryTerm }) {
  return (
    <div className={styles.term}>
      <dt>
        <span className={styles.termName}>{item.term}</span>
        {item.short ? (
          <span className={styles.short}>
            <Markdown inline>{item.short}</Markdown>
          </span>
        ) : null}
      </dt>
      <dd>
        <Markdown inline>{item.definition}</Markdown>{" "}
        <Link
          className={styles.termLink}
          href={item.href}
          aria-label={`${item.term}, chapter ${item.nn}`}
        >
          Ch. {item.nn} →
        </Link>
      </dd>
    </div>
  );
});

function Glossary({ terms }: { terms: LibraryTerm[] }) {
  const [query, setQuery] = useState("");
  const deferred = useDeferredValue(query);
  const index = useMemo(
    () =>
      terms.map((item) => ({
        item,
        name: normalize(item.term),
        text: normalize(`${item.term} ${item.short} ${item.definition}`),
      })),
    [terms],
  );
  const shown = useMemo(() => searchTerms(index, deferred), [index, deferred]);

  return (
    <section id="glossary" className={styles.section} aria-labelledby="glossary-title">
      <div className={styles.sectionHead}>
        <h2 id="glossary-title">Glossary</h2>
        <p className={styles.count} role="status">
          {shown.length === terms.length
            ? plural(terms.length, "term")
            : `${shown.length} of ${plural(terms.length, "term")}`}
        </p>
      </div>
      <input
        type="search"
        className={styles.search}
        aria-label="Search the glossary"
        placeholder="Search terms, such as MTTF or cut set"
        autoComplete="off"
        spellCheck={false}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {shown.length ? (
        <dl className={styles.terms}>
          {shown.map((item) => (
            <Term key={item.term} item={item} />
          ))}
        </dl>
      ) : (
        <p className={styles.empty}>No terms match “{deferred.trim()}”.</p>
      )}
    </section>
  );
}

/* ---- Source ---- */

function Source({ chapters }: { chapters: Chapter[] }) {
  return (
    <section id="source" className={styles.section} aria-labelledby="source-title">
      <div className={styles.sectionHead}>
        <h2 id="source-title">Source</h2>
      </div>
      <p className={styles.lede}>
        The chapters follow Marvin Rausand, Anne Barros and Arnljot Høyland,{" "}
        <cite>System Reliability Theory: Models, Statistical Methods, and Applications</cite>, 3rd
        edition (Wiley, 2021). The cases and data in this course are fictional.
      </p>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Ch.</th>
            <th scope="col">Book chapter</th>
            <th scope="col">Printed pages</th>
          </tr>
        </thead>
        <tbody>
          {chapters.map((chapter) => (
            <tr key={chapter.id}>
              <td>{chapter.nn}</td>
              <th scope="row">{chapter.sourceTitle}</th>
              <td>{chapter.range.join("–")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/* ---- Backup ---- */

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readBackup(raw: string): StudyData {
  // parseStudy reads an empty string as a fresh start, which would erase everything.
  if (!raw.trim()) throw new Error("Empty file");
  const data = parseStudy(raw);
  const recordsOk =
    isObject(data.records) &&
    Object.values(data.records).every(
      (record) =>
        isObject(record) &&
        ENTRIES.every(({ key }) => record[key] === undefined || typeof record[key] === "string") &&
        (record.lab === undefined || isObject(record.lab)),
    );
  const attemptsOk =
    isObject(data.attempts) &&
    Object.values(data.attempts).every((list) =>
      list.every(
        (attempt) =>
          isObject(attempt) &&
          isObject(attempt.spec) &&
          typeof attempt.spec.sessionId === "string" &&
          Array.isArray(attempt.spec.questions) &&
          isObject(attempt.responses) &&
          (attempt.submitted === undefined ||
            (isObject(attempt.submitted) &&
              typeof attempt.submitted.at === "number" &&
              typeof attempt.submitted.score === "number" &&
              Array.isArray(attempt.submitted.missed))),
      ),
    );
  if (!recordsOk || !attemptsOk) throw new Error("Different study format");
  return data;
}

function describe(data: StudyData) {
  const records = Object.values(data.records);
  const entries = records.reduce((sum, record) => sum + savedEntries(record).length, 0);
  const quizzes = Object.values(data.attempts)
    .flat()
    .filter((attempt) => attempt.submitted).length;
  return [
    plural(records.filter((record) => record.done).length, "finished lesson"),
    plural(quizzes, "checked quiz").replace("quizs", "quizzes"),
    plural(entries, "notebook entry").replace("entrys", "entries"),
  ].join(", ");
}

/** Replaces saved work and reports whether the browser kept the new copy. */
function replaceAndCheck(next: StudyData | null) {
  replaceStudy(next);
  try {
    return localStorage.getItem(STORAGE_KEY) === JSON.stringify(next ?? empty);
  } catch {
    return false;
  }
}

type Pending = { kind: "reset" } | { kind: "import"; name: string; data: StudyData };
type Message = { text: string; error?: boolean };

const NOT_KEPT = "The browser did not save the change, so it lasts only until you close this tab.";

function Backup({ course }: { course: Course }) {
  const { data, ready, today } = course;
  const [pending, setPending] = useState<Pending | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLButtonElement>(null);
  const resetRef = useRef<HTMLButtonElement>(null);

  function exportData() {
    download(
      `reliability-backup-${today}.json`,
      "application/json",
      `${JSON.stringify(data, null, 2)}\n`,
    );
  }

  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setPending(null);
    setMessage(null);
    try {
      const next = readBackup(await file.text());
      setPending({ kind: "import", name: file.name, data: next });
    } catch {
      setMessage({
        text: `${file.name} is not a backup from this course. Nothing changed.`,
        error: true,
      });
    } finally {
      // Lets the same file be chosen again.
      input.value = "";
    }
  }

  function close() {
    (pending?.kind === "reset" ? resetRef : importRef).current?.focus();
    setPending(null);
  }

  function confirm() {
    if (!pending) return;
    const kept = replaceAndCheck(pending.kind === "import" ? pending.data : null);
    const done = pending.kind === "import" ? `Imported ${pending.name}.` : "Progress reset.";
    setMessage(kept ? { text: done } : { text: `${done} ${NOT_KEPT}`, error: true });
    close();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  }

  return (
    <section id="backup" className={styles.section} aria-labelledby="backup-title">
      <div className={styles.sectionHead}>
        <h2 id="backup-title">Backup</h2>
      </div>
      <p className={styles.lede}>
        Your progress, answers and notes are saved only in this browser. Export a file to keep a
        copy or move to another device.
      </p>
      <p className={styles.saved}>
        {ready ? `Saved now: ${describe(data)}.` : "Loading saved work…"}
      </p>
      <div className={`action-row ${styles.actions}`}>
        <button type="button" className="ui-button" disabled={!ready} onClick={exportData}>
          Export study data
        </button>
        <button
          ref={importRef}
          type="button"
          className="ui-button quiet"
          disabled={!ready}
          onClick={() => fileRef.current?.click()}
        >
          Import a file
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          aria-label="Backup file"
          onChange={chooseFile}
        />
        <button
          ref={resetRef}
          type="button"
          className={`ui-button quiet ${styles.danger}`}
          disabled={!ready}
          onClick={() => {
            setMessage(null);
            setPending({ kind: "reset" });
          }}
        >
          Reset progress
        </button>
      </div>
      {pending ? (
        <div
          key={pending.kind}
          className={styles.confirm}
          role="alertdialog"
          aria-labelledby="confirm-title"
          aria-describedby="confirm-text"
          onKeyDown={onKeyDown}
        >
          <h3 id="confirm-title">
            {pending.kind === "import" ? "Replace your saved work?" : "Erase all progress?"}
          </h3>
          <p id="confirm-text">
            {pending.kind === "import"
              ? `${pending.name} has ${describe(pending.data)}. It will replace everything saved in this browser: ${describe(data)}.`
              : `This erases every lesson, quiz attempt and note saved in this browser: ${describe(data)}. Export a copy first if you may want it back.`}
          </p>
          <div className="action-row">
            <button type="button" className={`ui-button ${styles.dangerFill}`} onClick={confirm}>
              {pending.kind === "import" ? "Replace saved work" : "Erase everything"}
            </button>
            <button type="button" className="ui-button quiet" autoFocus onClick={close}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      <p role="status" className={styles.message} data-error={message?.error || undefined}>
        {message?.text}
      </p>
    </section>
  );
}

/* ---- Page ---- */

export default function Library({ groups, sections, terms }: Props) {
  const course = useCourse();

  return (
    <main>
      <header className={styles.intro}>
        <h1>Course content</h1>
        <p>Find a lesson, reread your notes or look up a term.</p>
      </header>
      <SectionNav />
      <div className={styles.body}>
        <Chapters course={course} groups={groups} sections={sections} />
        <Notebook course={course} />
        <Glossary terms={terms} />
        <Source chapters={course.chapters} />
        <Backup course={course} />
      </div>
    </main>
  );
}
