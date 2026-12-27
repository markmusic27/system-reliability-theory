"use client";

import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

import { useCourse } from "@/lib/progress";

import styles from "./Home.module.css";

type Course = ReturnType<typeof useCourse>;
type Chapter = Course["chapters"][number];

const QUIZ_MINUTES = 20;
const QUIZ_QUESTIONS = 12;
const DAILY_CHAPTERS = 2;

/** Kept by chapter, so a day still reads correctly after work moves. */
const DECISIONS: Record<string, string> = {
  "chapter-01": "What counts as lost time?",
  "chapter-02": "Test cable routing.",
  "chapter-03": "Diagnose a stalled joint.",
  "chapter-04": "Find single points of failure.",
  "chapter-05": "Decide whether to screen incoming arms.",
  "chapter-06": "Test a standby arm and a failed transfer.",
  "chapter-07": "Rank hardware changes.",
  "chapter-08": "Challenge independence.",
  "chapter-09": "Separate hands-on repair from parts delays.",
  "chapter-10": "Read repeated failures by serial and exposure.",
  "chapter-11": "Compare a technician with a spare.",
  "chapter-12": "Judge alarm lead time.",
  "chapter-13": "Audit a protective function.",
  "chapter-14": "Rebuild the risk set with healthy arms included.",
  "chapter-15": "Assess a new lot.",
  "chapter-16": "Defend the fleet decision.",
};

function cx(...names: Array<string | false | null | undefined>) {
  return names.filter(Boolean).join(" ");
}

/** ISO dates are calendar days, so format them without a local time shift. */
function formatDate(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function formatDay(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function formatMinutes(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest}m`;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

function plural(count: number, noun: string) {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function lessonMinutes(chapter: Chapter) {
  return Math.max(0, chapter.minutes - QUIZ_MINUTES);
}

function stepsDone(chapters: readonly Chapter[]) {
  return chapters.reduce(
    (sum, chapter) => sum + Number(chapter.done) + Number(chapter.quizDone),
    0,
  );
}

function minutesLeft(chapters: readonly Chapter[]) {
  return chapters.reduce(
    (sum, chapter) =>
      sum +
      (chapter.done ? 0 : lessonMinutes(chapter)) +
      (chapter.quizDone ? 0 : QUIZ_MINUTES),
    0,
  );
}

const ICONS = {
  lesson: "M3.75 2.25h8.5v11.5h-8.5zM6 5.25h4M6 8h4M6 10.75h2.25",
  quiz: "M5.75 1.75h8.5v8.5h-4v4h-8.5v-8.5h4zM5.75 5.75h8.5M5.75 5.75v8.5M10 1.75v8.5M1.75 10H10",
  check: "m2.75 8.25 3.5 3.5 7-7.5",
  arrow: "M2.5 8h10.75M8.75 3.5l4.5 4.5-4.5 4.5",
  clock: "M8 1.75a6.25 6.25 0 1 0 0 12.5 6.25 6.25 0 0 0 0-12.5ZM8 4.5V8l2.5 2.25",
  alert: "M8 2.25 14.25 13.5H1.75zM8 6.5v3.25M8 11v1.25",
} as const;

function Icon({ name, className }: { name: keyof typeof ICONS; className?: string }) {
  return (
    <svg className={cx(styles.icon, className)} viewBox="0 0 16 16" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

/* ---- The first shift ---- */

const SHIFT_MINUTES = 480;
const HIGH = 13;
const LOW = 37;
const TRACK_HEIGHT = 50;

type TraceState = "ready" | "down" | "rejected" | "idle";

type Trace = {
  name: string;
  note: string;
  tone: "down" | "rejected";
  total: number;
  description: string;
  segments: ReadonlyArray<{ from: number; to: number; state: TraceState }>;
  label: { at: number; text: string; tone: "ready" | "down" };
};

/** Minutes after 08:00. Ready segments add up to each row's total. */
const TRACES: readonly Trace[] = [
  {
    name: "Original arm",
    note: "camera lost 09:00",
    tone: "down",
    total: 60,
    description:
      "Ready from 08:00 until the wrist camera is lost at 09:00. Down for the rest of the shift with no part available.",
    segments: [
      { from: 0, to: 60, state: "ready" },
      { from: 60, to: 480, state: "down" },
    ],
    label: { at: 72, text: "no part today", tone: "down" },
  },
  {
    name: "Station",
    note: "down 12 min",
    tone: "down",
    total: 468,
    description:
      "Ready from 08:00 to 09:00. Down for 12 minutes while a spare arm is fitted and validated. Ready from 09:12 to 16:00.",
    segments: [
      { from: 0, to: 60, state: "ready" },
      { from: 60, to: 72, state: "down" },
      { from: 72, to: 480, state: "ready" },
    ],
    label: { at: 84, text: "spare validated 09:12", tone: "ready" },
  },
  {
    name: "Accepted data",
    note: "30 min rejected",
    tone: "rejected",
    total: 438,
    description:
      "Nothing recorded from 09:00 to 09:12. Recording from 14:00 to 14:30 was later rejected. The rest was accepted.",
    segments: [
      { from: 0, to: 60, state: "ready" },
      { from: 60, to: 72, state: "idle" },
      { from: 72, to: 360, state: "ready" },
      { from: 360, to: 390, state: "rejected" },
      { from: 390, to: 480, state: "ready" },
    ],
    label: { at: 84, text: "recording", tone: "ready" },
  },
];

const HOURS = [
  { at: 0, text: "08" },
  { at: 60, text: "09" },
  { at: 240, text: "12" },
  { at: 360, text: "14" },
  { at: 480, text: "16" },
] as const;

const STATE_CLASS: Record<TraceState, string | undefined> = {
  ready: styles.ready,
  down: styles.down,
  rejected: styles.rejected,
  idle: styles.idle,
};

function position(minute: number) {
  return `${(minute / SHIFT_MINUTES) * 100}%`;
}

function TraceTrack({ trace, failure }: { trace: Trace; failure: boolean }) {
  return (
    <svg className={styles.track} width="100%" height={TRACK_HEIGHT} aria-hidden="true">
      {HOURS.slice(1, -1).map((hour) => (
        <line
          key={hour.at}
          className={cx(styles.guide, hour.at === 60 && styles.guideFailure)}
          x1={position(hour.at)}
          x2={position(hour.at)}
          y1="0"
          y2="100%"
        />
      ))}
      {trace.segments.map(({ from, to, state }) => {
        const y = state === "ready" ? HIGH : LOW;
        return (
          <g key={from} className={STATE_CLASS[state]}>
            <rect
              className={styles.area}
              x={position(from)}
              y={HIGH}
              width={position(to - from)}
              height={LOW - HIGH}
              fill={state === "rejected" ? "url(#shift-rejected)" : undefined}
            />
            <line
              className={styles.level}
              x1={position(from)}
              x2={position(to)}
              y1={y}
              y2={y}
            />
          </g>
        );
      })}
      {trace.segments.slice(1).map(({ from }) => (
        <line
          key={from}
          className={styles.edge}
          x1={position(from)}
          x2={position(from)}
          y1={HIGH - 1}
          y2={LOW + 1}
        />
      ))}
      <text
        className={cx(
          styles.traceLabel,
          trace.label.tone === "down" && styles.traceLabelDown,
        )}
        x={position(trace.label.at)}
        y="29"
      >
        {trace.label.text}
      </text>
      {failure ? (
        <svg className={styles.failure} x={position(60)} y={HIGH}>
          <circle className={styles.failureDisc} r="7" />
          <path className={styles.failureCross} d="m-3-3 6 6m0-6-6 6" />
        </svg>
      ) : null}
    </svg>
  );
}

function FirstShift() {
  return (
    <figure className={styles.shift} aria-labelledby="shift-title">
      <svg className={styles.defs} width="0" height="0" aria-hidden="true" focusable="false">
        <defs>
          <pattern
            id="shift-rejected"
            width="5"
            height="5"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line className={styles.hatch} x1="0" x2="0" y1="0" y2="5" />
          </pattern>
        </defs>
      </svg>
      <p id="shift-title" className={styles.shiftTitle}>
        The arm never came back. The station lost 12 minutes.
      </p>
      <ul className={styles.traces}>
        {TRACES.map((trace, index) => (
          <li key={trace.name} className={styles.trace}>
            <p className={styles.traceName}>
              {trace.name}
              <span
                className={cx(
                  styles.traceNote,
                  trace.tone === "down" ? styles.noteDown : styles.noteRejected,
                )}
              >
                {trace.note}
              </span>
            </p>
            <TraceTrack trace={trace} failure={index === 0} />
            <p className={styles.traceTotal}>
              {trace.total}
              <span>/{SHIFT_MINUTES}</span>
              <span className={styles.srOnly}> minutes. {trace.description}</span>
            </p>
          </li>
        ))}
      </ul>
      <div className={styles.axis} aria-hidden="true">
        <div className={styles.hours}>
          {HOURS.map((hour) => (
            <span
              key={hour.at}
              className={cx(hour.at === 60 && styles.hourFailure)}
              style={{ left: position(hour.at) }}
            >
              {hour.text}
              <span className={styles.hourMinutes}>:00</span>
            </span>
          ))}
        </div>
        <span className={styles.unit}>min</span>
      </div>
      <figcaption className={styles.caption}>(Rig 07, one simulated shift, 08:00–16:00)</figcaption>
    </figure>
  );
}

/* ---- Progress ---- */

function PaceLine({ course, complete }: { course: Course; complete: boolean }) {
  const { chapters, days, today, ready } = course;
  const first = days[0];
  const last = days[days.length - 1];
  const day = days.find((item) => item.date === today);
  let label = "Today";
  let value = "–";

  if (ready && complete) {
    label = "Remaining";
    value = "Nothing";
  } else if (ready && day) {
    const planned = chapters.filter((chapter) => day.chapters.includes(chapter.id));
    const left = planned.length * 2 - stepsDone(planned);
    value = left
      ? `${plural(left, "step")} · ${formatMinutes(minutesLeft(planned))}`
      : planned.length
        ? "Done"
        : "Nothing planned";
  } else if (ready && first && today < first.date) {
    label = "Starts";
    value = formatDate(first.date);
  } else if (ready && last && today > last.date) {
    label = "Remaining";
    value = `${plural(chapters.length * 2 - stepsDone(chapters), "step")} · ${formatMinutes(minutesLeft(chapters))}`;
  } else if (ready) {
    value = "Nothing planned";
  }

  return (
    <p className={styles.pace}>
      <span>{label}</span>
      <span className={styles.paceValue}>{value}</span>
    </p>
  );
}

function CourseProgress({ course, complete }: { course: Course; complete: boolean }) {
  const { chapters, today, ready, extra } = course;
  const deadline = chapters[chapters.length - 1]?.date ?? today;
  const total = chapters.length * 2;
  const steps = stepsDone(chapters);
  const finished = chapters.filter((chapter) => chapter.done && chapter.quizDone).length;

  return (
    <div className={styles.progress}>
      <div className={styles.progressTop}>
        <div>
          <p className={styles.progressTitle}>Course progress</p>
          <p className={styles.progressNote}>
            {ready ? finished : "–"} of {chapters.length} chapters complete
          </p>
        </div>
        <p className={styles.progressCount}>
          {ready ? steps : "–"}
          <span>/{total}</span>
          <span className={styles.srOnly}> steps</span>
        </p>
      </div>
      <div
        className={styles.bar}
        role="progressbar"
        aria-label="Course progress"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={ready ? steps : undefined}
        aria-valuetext={ready ? `${steps} of ${total} steps` : undefined}
      >
        <span style={{ width: `${ready && total ? (steps / total) * 100 : 0}%` }} />
      </div>
      <PaceLine course={course} complete={complete} />
      {ready && extra > 0 ? (
        <p className={styles.extra}>
          <Icon name="alert" />
          <span>
            {today > deadline
              ? `${plural(extra, "chapter")} still open after ${formatDay(deadline)}`
              : `${plural(extra, "extra session")} needed to finish by ${formatDay(deadline)}`}
          </span>
        </p>
      ) : null}
    </div>
  );
}

/* ---- Up next ---- */

function UpNext({ course }: { course: Course }) {
  const { chapters, days, next, ready } = course;

  if (!ready) {
    return (
      <div className={cx(styles.next, styles.nextPending)} aria-busy="true">
        <div className={styles.nextMain}>
          <span className={styles.nextIcon} />
          <span className={styles.srOnly}>Loading your progress</span>
        </div>
        <div className={styles.nextAction}>
          <span className={styles.nextButton} />
        </div>
      </div>
    );
  }

  const chapter = next && chapters.find((item) => item.id === next.chapterId);

  if (!next || !chapter) {
    return (
      <div className={cx(styles.next, styles.nextComplete)}>
        <div className={styles.nextMain}>
          <span className={cx(styles.nextIcon, styles.nextIconDone)}>
            <Icon name="check" />
          </span>
          <div className={styles.nextText}>
            <p className={styles.eyebrow}>Course complete</p>
            <p className={styles.nextTitle}>
              All {chapters.length} chapters and quizzes are finished.
            </p>
          </div>
        </div>
        <div className={styles.nextAction}>
          <Link href="/review" className={styles.nextButton}>
            Practice
            <Icon name="arrow" />
          </Link>
        </div>
      </div>
    );
  }

  const day = days.find((item) => item.chapters.includes(chapter.id));
  const resume = next.quiz ? chapter.quizStarted : chapter.started;
  const action = resume ? "Resume" : next.quiz ? "Take quiz" : "Start";

  return (
    <div className={styles.next}>
      <Link href={next.href} className={styles.nextMain}>
        <span className={styles.nextIcon}>
          <Icon name={next.quiz ? "quiz" : "lesson"} />
        </span>
        <span className={styles.nextText}>
          <span className={styles.eyebrow}>
            {day ? `${formatDate(day.date)} · ` : ""}Chapter {chapter.nn} ·{" "}
            {next.quiz ? "Quiz" : "Lesson"}
          </span>
          <span className={styles.nextTitle}>
            {next.quiz ? `Review ${chapter.topic}` : chapter.title}
          </span>
          <span className={styles.nextMeta}>
            <Icon name="clock" />
            {next.quiz
              ? `${QUIZ_QUESTIONS} questions, about ${QUIZ_MINUTES} minutes`
              : `${lessonMinutes(chapter)} minute lesson`}
          </span>
        </span>
      </Link>
      <div className={styles.nextAction}>
        <Link href={next.href} className={styles.nextButton}>
          {action}
          <Icon name="arrow" />
        </Link>
      </div>
    </div>
  );
}

/* ---- Syllabus ---- */

/** Hardware from the cases, drawn on a 24 unit grid. */
const STICKERS = [
  // Wrist camera
  <path key="camera" d="M3.5 7.5h4l1.5-2.5h6l1.5 2.5h4v11h-17zM12 9.5a3.25 3.25 0 1 0 0 6.5 3.25 3.25 0 0 0 0-6.5Z" />,
  // Encoder disc
  <path key="encoder" d="M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17ZM12 9.75a2.25 2.25 0 1 0 0 4.5 2.25 2.25 0 0 0 0-4.5ZM12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3M6 6l2.1 2.1M15.9 15.9 18 18M18 6l-2.1 2.1M8.1 15.9 6 18" />,
  // Arm
  <path key="arm" d="M4 20.5h8M6 20.5v-4h4v4M8 16.5 6.5 9l8-4.5M14.5 4.5l4 3.5M18.5 8v3.5M18.5 8H22M6.5 7.25a1.75 1.75 0 1 0 0 3.5 1.75 1.75 0 0 0 0-3.5Z" />,
  // Cable and connectors
  <path key="cable" d="M3 4.5h5v5H3zM16 14.5h5v5h-5zM8 7h5.5a3 3 0 0 1 0 6h-4a2 2 0 0 0 0 4H16" />,
  // Module and spare
  <path key="spare" d="M9.5 9.5v-6h11v11h-6M3.5 9.5h11v11h-11zM6.5 15l2 2 3.5-4" />,
] as const;

const STICKER_PLACES = [
  { rotation: -7, right: 82 },
  { rotation: 6, right: 104 },
  { rotation: -5, right: 76 },
  { rotation: 7, right: 116 },
  { rotation: -6, right: 90 },
] as const;

function DaySticker({ index }: { index: number }) {
  const slot = index % STICKERS.length;
  const place = STICKER_PLACES[slot] ?? STICKER_PLACES[0];

  return (
    <span
      className={styles.sticker}
      style={
        {
          right: place.right,
          "--sticker-rotation": `${place.rotation}deg`,
        } as CSSProperties
      }
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24">{STICKERS[slot]}</svg>
    </span>
  );
}

function StepRow({
  href,
  kind,
  label,
  title,
  meta,
  done,
  started,
}: {
  href: string;
  kind: "lesson" | "quiz";
  label: string;
  title: string;
  meta: string;
  done: boolean;
  started: boolean;
}) {
  return (
    <li>
      <Link href={href} className={styles.row}>
        <span
          className={cx(
            styles.rowIcon,
            started && !done && styles.rowIconStarted,
            done && styles.rowIconDone,
          )}
        >
          <Icon name={done ? "check" : kind} />
        </span>
        <span className={styles.rowText}>
          <span className={styles.rowLabel}>{label}</span>
          <span className={styles.rowTitle}>{title}</span>
          <span className={styles.rowMeta}>{meta}</span>
          <span className={styles.srOnly}>
            {done ? "Complete" : started ? "In progress" : "Not started"}
          </span>
        </span>
        <Icon name="arrow" className={styles.rowArrow} />
      </Link>
    </li>
  );
}

function ChapterRows({ chapter }: { chapter: Chapter }) {
  const quizMeta = chapter.quizDone
    ? chapter.best === null
      ? `${QUIZ_QUESTIONS} questions`
      : `Best ${chapter.best}/${QUIZ_QUESTIONS}`
    : chapter.quizStarted
      ? "In progress"
      : `${QUIZ_QUESTIONS} questions · about ${QUIZ_MINUTES} min`;

  return (
    <>
      <StepRow
        href={`/chapter/${chapter.nn}`}
        kind="lesson"
        label={`Chapter ${chapter.nn} · Lesson`}
        title={chapter.title}
        meta={`${lessonMinutes(chapter)} min${chapter.started && !chapter.done ? " · in progress" : ""}`}
        done={chapter.done}
        started={chapter.started}
      />
      <StepRow
        href={`/chapter/${chapter.nn}/quiz`}
        kind="quiz"
        label="Quiz"
        title={`Review ${chapter.topic}`}
        meta={quizMeta}
        done={chapter.quizDone}
        started={chapter.quizStarted}
      />
    </>
  );
}

function DayCard({
  number,
  heading,
  chapters,
  isToday = false,
  unplaced = 0,
  sticker,
}: {
  number: string;
  heading: string;
  chapters: readonly Chapter[];
  isToday?: boolean;
  /** Chapters on this card that no remaining day has room for. */
  unplaced?: number;
  sticker?: ReactNode;
}) {
  const total = chapters.length * 2;
  const done = stepsDone(chapters);
  const complete = total > 0 && done === total;
  const lessons = chapters.reduce((sum, chapter) => sum + lessonMinutes(chapter), 0);
  const minutes = chapters.reduce((sum, chapter) => sum + chapter.minutes, 0);

  return (
    <article
      className={cx(styles.card, isToday && styles.cardToday)}
      aria-current={isToday ? "date" : undefined}
    >
      {complete ? sticker : null}
      <div className={styles.cardHead}>
        <h3>
          <span className={styles.cardNumber}>
            <span aria-hidden="true">§</span>
            {number}
          </span>
          {heading}
        </h3>
        <span className={styles.cardCount}>
          {isToday ? <span className={styles.today}>Today</span> : null}
          {done}/{total}
          <span className={styles.srOnly}> steps complete</span>
        </span>
      </div>
      <div className={styles.cardTheme}>
        <p>{chapters.map((chapter) => DECISIONS[chapter.id] ?? chapter.topic).join(" ")}</p>
        <p className={styles.cardTime}>
          {formatMinutes(minutes)} · {formatMinutes(lessons)} lesson
          {chapters.length === 1 ? "" : "s"} + {formatMinutes(chapters.length * QUIZ_MINUTES)}{" "}
          quiz{chapters.length === 1 ? "" : "zes"}
        </p>
        {unplaced ? (
          <p className={styles.cardUnplaced}>
            <Icon name="alert" />
            {plural(unplaced, "extra session")} needed
          </p>
        ) : null}
      </div>
      <ul className={styles.rows}>
        {chapters.map((chapter) => (
          <ChapterRows key={chapter.id} chapter={chapter} />
        ))}
      </ul>
    </article>
  );
}

function Syllabus({ course }: { course: Course }) {
  const { chapters, days, today, ready, extra } = course;
  const byId = new Map(chapters.map((chapter) => [chapter.id, chapter]));
  // A day whose work has moved drops out, so number by the original calendar.
  const calendar = [...new Set(chapters.map((chapter) => chapter.date))];

  return (
    <section aria-labelledby="days-heading">
      <div className={styles.syllabusHead}>
        <div>
          <p className={styles.sectionLabel}>Syllabus</p>
          <h2 id="days-heading" className={styles.syllabusTitle}>
            {plural(days.length, "day")}
          </h2>
        </div>
        <p className={styles.syllabusNote}>One or two chapters a day</p>
      </div>
      <div className={styles.grid}>
        {days.map((day) => {
          const planned = day.chapters.flatMap((id) => byId.get(id) ?? []);
          const index = calendar.indexOf(day.date);
          const open = planned.filter((chapter) => !chapter.done || !chapter.quizDone);
          // Overflow stays on its own date: past days have no slots, later ones two.
          const slots = day.date < today ? 0 : DAILY_CHAPTERS - (planned.length - open.length);
          return (
            <DayCard
              key={day.date}
              number={String(index + 1).padStart(2, "0")}
              heading={formatDate(day.date)}
              isToday={ready && day.date === today}
              chapters={planned}
              unplaced={ready && extra > 0 ? Math.max(0, open.length - slots) : 0}
              sticker={<DaySticker index={index} />}
            />
          );
        })}
      </div>
    </section>
  );
}

export default function Home() {
  const course = useCourse();
  const complete =
    course.chapters.length > 0 &&
    course.chapters.every((chapter) => chapter.done && chapter.quizDone);

  return (
    <main className={styles.page}>
      <section className={styles.intro}>
        <div className={styles.introMain}>
          <h1 className={styles.title}>Reliability Engineering</h1>
          <FirstShift />
        </div>
        <CourseProgress course={course} complete={complete} />
      </section>
      <section className={styles.continue} aria-labelledby="continue-heading">
        <p className={styles.sectionLabel}>Up next</p>
        <h2 id="continue-heading" className={styles.continueTitle}>
          Continue learning
        </h2>
        <UpNext course={course} />
      </section>
      <Syllabus course={course} />
    </main>
  );
}
