"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { BUNDLE_PART_LABELS } from "@/data/quiz-schema";
import { bestResult } from "@/lib/plan";
import { saveAttempt, useCourse } from "@/lib/progress";
import {
  QUIZ_MINUTES,
  QUIZ_SESSION_QUESTION_COUNT,
  answerQuizSessionNumericQuestion,
  answerQuizSessionQuestion,
  createGlobalReviewQuizSession,
  createPostLectureQuizSession,
  evaluateQuizSession,
  formatNumericQuizAnswer,
  getQuizQuestionCorrectOptionIds,
  getQuizQuestionOptions,
  isMultipleAnswerQuestion,
  isNumericAnswerQuestion,
  materializeQuizSession,
  parseNumericQuizAnswer,
  skipQuizSessionQuestion,
  type QuizSession,
  type QuizSessionBank,
  type QuizSessionQuestion,
  type QuizSessionResponse,
  type QuizSessionResponseMap,
} from "@/lib/quiz-session";
import type { Attempt, Chapter } from "@/lib/types";
import Markdown from "./Markdown";
import s from "./Quiz.module.css";

/** With a chapter this is its quiz. Without one it is cumulative review. */
type Props = { chapter?: Chapter; banks: QuizSessionBank[] };
type Placed = { question: QuizSessionQuestion; number: number };

const NONE: Attempt[] = [];
const NUMBER_WORDS = ["", "one", "two", "three", "four", "five", "six"];
const pad = (n: number) => String(n).padStart(2, "0");

function createSession(
  banks: QuizSessionBank[],
  done: string[],
  target: string | null,
  seed: string,
) {
  const quizzes = target
    ? [
        ...banks.filter((b) => b.lectureId !== target && done.includes(b.lectureId)),
        ...banks.filter((b) => b.lectureId === target),
      ]
    : banks;
  for (let draw = 0; draw < 60; draw++) {
    try {
      const options = { quizzes, seed: seed + ":" + draw };
      return target
        ? createPostLectureQuizSession({ ...options, lectureId: target })
        : createGlobalReviewQuizSession({ ...options, completedLectureIds: done });
    } catch {
      /* another draw may balance; otherwise the caller explains */
    }
  }
  return null;
}

function restoreSession(
  attempt: Attempt | undefined,
  banks: QuizSessionBank[],
  target: string | null,
) {
  if (!attempt) return null;
  try {
    const session = materializeQuizSession(attempt.spec, banks);
    return session?.spec.targetLectureId === target ? session : null;
  } catch {
    return null;
  }
}

/** The seed names how many finished chapters the draw could review. */
function seedPrefix(id: string, target: string | null, banks: QuizSessionBank[], done: string[]) {
  return (
    id +
    ":" +
    banks.filter((b) => b.lectureId !== target && done.includes(b.lectureId)).length +
    ":"
  );
}

function freshSeed(prefix: string) {
  return (
    prefix +
    (globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36))
  );
}

const answerSize = (answer: number | readonly number[]) =>
  typeof answer === "number" ? 1 : answer.length;

/** The engine splits on commas, so 1,520 would read as two numbers. */
function cleanNumeric(value: string, answer: number | readonly number[]) {
  const text = value.replace(/[\u2212\u2013]/g, "-");
  if (answerSize(answer) > 1) return text;
  return text.replace(/(?<![\d.,])[1-9]\d{0,2}(?:,\d{3})+(?![\d,])/g, (group) =>
    group.replaceAll(",", ""),
  );
}

/** Text that isn't yet the number, or count of numbers, asked for. */
function isUnreadable(
  question: Extract<QuizSessionQuestion, { answerMode: "numeric" }>,
  value: string,
) {
  return (
    parseNumericQuizAnswer(value, question.answerLabel)?.length !==
    answerSize(question.correctAnswer)
  );
}

function isResolved(question: QuizSessionQuestion, response?: QuizSessionResponse) {
  if (!response) return false;
  if (response.kind === "skipped") return true;
  return isNumericAnswerQuestion(question)
    ? response.numericValue !== undefined && !isUnreadable(question, response.numericValue)
    : !!response.optionIds?.length;
}

function numericPlaceholder(answer: number | readonly number[]) {
  const size = answerSize(answer);
  return size === 1 ? "one number" : (NUMBER_WORDS[size] ?? size) + " numbers, comma separated";
}

function shownAnswer(answer: number | readonly number[]) {
  const round = (n: number) => Number(n.toPrecision(6));
  return formatNumericQuizAnswer(typeof answer === "number" ? round(answer) : answer.map(round));
}

function groupQuestions(questions: readonly QuizSessionQuestion[]) {
  const groups: Placed[][] = [];
  questions.forEach((question, i) => {
    const placed = { question, number: i + 1 };
    if (question.bundle && question.bundle.partIndex > 0) groups.at(-1)!.push(placed);
    else groups.push([placed]);
  });
  return groups;
}

function scoreMessage(score: number, total: number, skipped: number) {
  if (score === total) return "Every part correct, from memory.";
  if (skipped === total) return "Read the explanations, then try another mix from memory.";
  if (skipped > 0 && score + skipped === total)
    return "Everything you attempted was correct. Read the skipped explanations before the next try.";
  if (score >= Math.ceil(total * 0.6))
    return "Solid recall. Work through the misses while the cases are fresh.";
  return "Now you know what to revisit. Read the explanations, then try another mix.";
}

/** Bring a question or the result into view and hand it keyboard focus. */
function goTo(id: string) {
  requestAnimationFrame(() => {
    const node = document.getElementById(id);
    node?.focus({ preventScroll: true });
    node?.scrollIntoView({ block: "start" });
  });
}

function Mark({ right }: { right: boolean }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="13"
      height="13"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d={right ? "m3 8.5 3.2 3.2L13 5" : "m4 4 8 8M12 4l-8 8"} />
    </svg>
  );
}

export default function Quiz({ chapter, banks }: Props) {
  const { ready, data, chapters, next } = useCourse();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const starting = useRef<string | null>(null);
  const landed = useRef(false);

  const target = chapter?.id ?? null;
  const id = target ?? "review";
  const path = chapter ? "/chapter/" + chapter.nn + "/quiz" : "/review";
  const attempts = data.attempts[id] ?? NONE;
  const attempt = attempts.at(-1);
  const lessonDone = !!chapter && !!data.records[chapter.id]?.done;
  const done = useMemo(() => chapters.filter((c) => c.done).map((c) => c.id), [chapters]);
  const prefix = useMemo(() => seedPrefix(id, target, banks, done), [id, target, banks, done]);
  // An untouched draft is drawn again once there are more chapters to review.
  const stale =
    !!attempt &&
    !attempt.submitted &&
    !Object.keys(attempt.responses).length &&
    !attempt.spec.seed.startsWith(prefix);
  const session = useMemo(
    () => (stale ? null : restoreSession(attempt, banks, target)),
    [stale, attempt, banks, target],
  );
  const groups = useMemo(() => (session ? groupQuestions(session.questions) : []), [session]);
  const locked = !chapter && done.length === 0;
  const hasBank = !chapter || banks.some((b) => b.lectureId === chapter.id);
  const failed = useMemo(
    () => ready && !session && !locked && !createSession(banks, done, target, "probe"),
    [ready, session, locked, banks, done, target],
  );

  useEffect(() => {
    if (session) {
      starting.current = null;
      return;
    }
    if (!ready || locked || failed) return;
    // Effects run twice in development. One missing session starts one attempt.
    const key = attempt?.spec.sessionId ?? "first";
    if (starting.current === key) return;
    starting.current = key;
    const fresh = createSession(banks, done, target, freshSeed(prefix));
    if (fresh)
      saveAttempt(
        id,
        { spec: fresh.spec, responses: {} },
        attempt && !attempt.submitted ? attempt.spec.sessionId : undefined,
      );
  }, [ready, session, locked, failed, attempt, banks, done, target, id, prefix]);

  // Questions render only after saved work loads, so the browser's own jump to
  // #q-3 on the way back from a lesson has already missed.
  useEffect(() => {
    if (!session || landed.current) return;
    landed.current = true;
    const hash = location.hash.slice(1);
    if (!/^q-\d+$/.test(hash)) return;
    const land = () => document.getElementById(hash)?.scrollIntoView({ block: "start" });
    requestAnimationFrame(land);
    if (document.fonts.status === "loading") void document.fonts.ready.then(land);
  }, [session]);

  const submitted = attempt?.submitted;
  const best = bestResult(attempts);
  const label = (chapterId: string) => {
    const c = chapters.find((x) => x.id === chapterId);
    return c
      ? "Chapter " + c.nn + " · " + c.topic
      : chapterId === "synthesis"
        ? "Across chapters"
        : chapterId;
  };
  const count = session?.questions.length ?? QUIZ_SESSION_QUESTION_COUNT;
  const reviewCount = session?.questions.filter((q) => q.origin === "review").length ?? 0;
  const about = chapter
    ? reviewCount
      ? `Questions 1–${reviewCount} revisit chapters you finished. Questions ${reviewCount + 1}–${count} work through ${chapter.topic}.`
      : `${count} questions on ${chapter.topic}.`
    : `${count} questions drawn only from chapters you finished. Each attempt is a new mix.`;

  let body: ReactNode;
  if (!ready)
    body = (
      <p className={s.loading} role="status">
        Loading your saved work…
      </p>
    );
  else if (locked)
    body = (
      <div className={s.empty}>
        <h2>Finish a lesson to unlock its questions.</h2>
        <p>Review only asks about chapters you have completed.</p>
        <Link className="ui-button" href={next?.href ?? "/"}>
          {next ? "Go to the next lesson" : "Back to the syllabus"} →
        </Link>
      </div>
    );
  else if (failed)
    body = (
      <div className={s.empty} role="status">
        <h2>This quiz can’t start yet.</h2>
        <p>
          {!hasBank
            ? "The question bank for this chapter is missing or can’t be read. The lesson still works."
            : `There aren’t enough usable questions here to fill ${QUIZ_SESSION_QUESTION_COUNT} places.`}{" "}
          Your saved results are untouched.
        </p>
        <Link className="ui-button quiet" href={chapter ? "/chapter/" + chapter.nn : "/"}>
          {chapter ? "Open the lesson" : "Back to the syllabus"}
        </Link>
      </div>
    );
  else if (!session || !attempt)
    body = (
      <p className={s.loading} role="status">
        Preparing your questions…
      </p>
    );
  else body = renderSession(session, attempt);

  function renderSession(session: QuizSession, attempt: Attempt) {
    const { responses } = attempt;
    const result = evaluateQuizSession(session, responses);
    const total = session.questions.length;
    const missing = session.questions.flatMap((q, i) =>
      isResolved(q, responses[q.key]) ? [] : [i + 1],
    );
    const resolved = total - missing.length;
    const missed = session.questions.flatMap((q, i) =>
      result.correctness[q.key] === true ? [] : [i + 1],
    );

    const save = (nextResponses: QuizSessionResponseMap) =>
      saveAttempt(id, { ...attempt, responses: nextResponses });
    const clear = (key: string) => {
      const rest = { ...responses };
      delete rest[key];
      save(rest);
    };
    function choose(question: QuizSessionQuestion, optionId: string, checked: boolean) {
      const response = responses[question.key];
      const current = response?.kind === "answer" ? (response.optionIds ?? []) : [];
      const chosen = !isMultipleAnswerQuestion(question)
        ? [optionId]
        : checked
          ? [...current, optionId]
          : current.filter((x) => x !== optionId);
      // Clearing the last box means unanswered.
      if (chosen.length) save(answerQuizSessionQuestion(responses, session, question.key, chosen));
      else clear(question.key);
    }
    function toggleSkip(key: string) {
      const response = responses[key];
      if (response?.kind !== "skipped") save(skipQuizSessionQuestion(responses, session, key));
      else if (response.previousNumericValue)
        save(
          answerQuizSessionNumericQuestion(responses, session, key, response.previousNumericValue),
        );
      else if (response.previousOptionIds?.length)
        save(answerQuizSessionQuestion(responses, session, key, response.previousOptionIds));
      else clear(key);
    }
    function check() {
      if (missing.length) return;
      saveAttempt(id, {
        ...attempt,
        submitted: {
          at: Date.now(),
          score: result.score,
          missed: session.questions
            .filter((q) => result.correctness[q.key] !== true)
            .map((q) => q.key),
        },
      });
      goTo("result");
    }
    function retry() {
      const fresh = createSession(banks, done, target, freshSeed(prefix));
      if (!fresh) return;
      saveAttempt(id, { spec: fresh.spec, responses: {} });
      goTo("q-1");
    }

    function renderQuestion({ question, number }: Placed) {
      const { key, bundle } = question;
      const response = responses[key];
      const skipped = response?.kind === "skipped";
      const numeric = isNumericAnswerQuestion(question);
      const multiple = isMultipleAnswerQuestion(question);
      const picked = response?.kind === "answer" ? response.optionIds : undefined;
      const correct = getQuizQuestionCorrectOptionIds(question);
      const right = result.correctness[key] === true;
      const name = attempt.spec.sessionId + ":" + key;
      const stored = response?.kind === "answer" ? (response.numericValue ?? "") : "";
      // Saved numbers are trimmed. Keep the spaces while someone is typing.
      const draft = drafts[name];
      const typed =
        numeric &&
        draft !== undefined &&
        cleanNumeric(draft, question.correctAnswer).trim() === stored
          ? draft
          : stored;
      const unreadable = numeric && !!stored && isUnreadable(question, stored);
      const part = bundle ? BUNDLE_PART_LABELS[bundle.partIndex] : null;
      const field = "q-" + number;

      const row = (
        rowId: string,
        marker: string,
        text: ReactNode,
        chosen: boolean,
        isRight: boolean,
        onPick: (checked: boolean) => void,
      ) => {
        const showRight = !!submitted && isRight;
        const showWrong = !!submitted && chosen && !isRight;
        return (
          <label
            key={rowId}
            className={s.option}
            data-picked={chosen || undefined}
            data-locked={submitted ? true : undefined}
            data-state={showRight ? "right" : showWrong ? "wrong" : undefined}
          >
            <input
              className={s.hidden}
              type={multiple ? "checkbox" : "radio"}
              name={name}
              value={rowId}
              checked={chosen}
              disabled={!!submitted}
              onChange={(e) => onPick(e.target.checked)}
            />
            <span className={s.marker} data-round={!multiple || undefined} aria-hidden="true">
              {showRight || showWrong ? <Mark right={showRight} /> : marker}
            </span>
            <span className={s.optionText}>
              {text}
              {(showRight || showWrong) && (
                <span className={s.verdict}>
                  {showWrong
                    ? "Your selection · incorrect"
                    : chosen
                      ? "Your selection · correct"
                      : "Correct answer · not selected"}
                </span>
              )}
            </span>
          </label>
        );
      };

      return (
        <fieldset
          key={key}
          id={field}
          tabIndex={-1}
          className={s.question}
          data-skipped={(skipped && !submitted) || undefined}
          aria-labelledby={field + "-label " + field + "-prompt"}
          aria-describedby={field + "-mode"}
        >
          <legend id={field + "-label"} className={s.hidden}>
            Question {number}
            {part && ", part " + part}
          </legend>
          <div className={s.ask}>
            <span className={s.number} aria-hidden="true">
              {part ? "(" + part + ")" : pad(number)}
            </span>
            <div className={s.askBody}>
              {!bundle && <p className={s.origin}>{origin(question)}</p>}
              <div id={field + "-prompt"} className={s.prompt}>
                <Markdown>{question.prompt}</Markdown>
              </div>
              <p id={field + "-mode"} className={s.mode}>
                {numeric
                  ? "Enter a value. Decimals and fractions like 1/3 both work."
                  : multiple
                    ? "Select all that apply. Credit needs the exact set."
                    : "Choose one answer."}
                {skipped && !submitted && <strong> Skipped</strong>}
              </p>
            </div>
          </div>

          {numeric ? (
            <div className={s.numeric}>
              <label className={s.hidden} htmlFor={field + "-value"}>
                Your answer{question.answerLabel && " in " + question.answerLabel}
              </label>
              <div className={s.entry}>
                <input
                  id={field + "-value"}
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={256}
                  value={typed}
                  disabled={!!submitted}
                  data-state={submitted ? (right ? "right" : "wrong") : undefined}
                  placeholder={submitted ? "No answer" : numericPlaceholder(question.correctAnswer)}
                  aria-invalid={unreadable || undefined}
                  aria-describedby={unreadable && !submitted ? field + "-error" : undefined}
                  onChange={(e) => {
                    setDrafts({ ...drafts, [name]: e.target.value });
                    save(
                      answerQuizSessionNumericQuestion(
                        responses,
                        session,
                        key,
                        cleanNumeric(e.target.value, question.correctAnswer),
                      ),
                    );
                  }}
                />
                {question.answerLabel && (
                  <span className={s.unit}>
                    <Markdown inline>{question.answerLabel}</Markdown>
                  </span>
                )}
              </div>
              {unreadable && !submitted && (
                <p id={field + "-error"} className={s.error}>
                  {parseNumericQuizAnswer(stored, question.answerLabel)
                    ? "Enter " + numericPlaceholder(question.correctAnswer) + "."
                    : "That isn’t a number yet. Leave out units and symbols."}
                </p>
              )}
              {submitted && (
                <p className={s.accepted}>
                  Correct answer: <b>{shownAnswer(question.correctAnswer)}</b>{" "}
                  {question.answerLabel && <Markdown inline>{question.answerLabel}</Markdown>}
                  {!!question.tolerance && <> · within ±{question.tolerance}</>}
                </p>
              )}
            </div>
          ) : (
            <div className={s.options}>
              {getQuizQuestionOptions(question).map((option, i) =>
                row(
                  option.id,
                  String.fromCharCode(65 + i),
                  <Markdown inline>{option.text}</Markdown>,
                  !!picked?.includes(option.id),
                  correct.includes(option.id),
                  (checked) => choose(question, option.id, checked),
                ),
              )}
            </div>
          )}

          {submitted ? (
            <div className={s.feedback} data-state={right ? "right" : "wrong"}>
              <p className={s.outcome}>{skipped ? "Skipped" : right ? "Correct" : "Not quite"}</p>
              <Markdown>{question.explanation}</Markdown>
              {sectionLink(question, number)}
            </div>
          ) : (
            <div className={s.skip}>
              <button type="button" className="ui-button quiet" onClick={() => toggleSkip(key)}>
                {skipped ? "Undo skip" : response ? "Skip instead" : "Skip question"}
                <span className={s.hidden}> {number}</span>
              </button>
            </div>
          )}
        </fieldset>
      );
    }

    return (
      <>
        <div className={s.bar}>
          <div className={s.counts}>
            <strong>
              Attempt {attempts.length}
              {submitted && " checked"}
            </strong>
            {submitted ? (
              <a href="#result">
                {submitted.score} / {total} · See result
              </a>
            ) : (
              <span aria-live="polite">
                {resolved - result.skipped} answered · {result.skipped} skipped · {missing.length}{" "}
                left
              </span>
            )}
          </div>
          <div
            className={s.track}
            role="progressbar"
            aria-label="Quiz progress"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={resolved}
            aria-valuetext={resolved + " of " + total + " questions answered or skipped"}
          >
            <span style={{ width: (resolved / total) * 100 + "%" }} />
          </div>
        </div>

        <div className={s.questions}>
          {groups.map((group) => {
            const { question, number } = group[0];
            if (!question.bundle) return renderQuestion(group[0]);
            return (
              <section
                key={question.key}
                className={s.scenario}
                aria-label={question.bundle.scenario}
              >
                <p className={s.origin}>
                  <span className={s.tag}>Multi-part</span> {origin(question)} · Questions {number}–
                  {number + group.length - 1}
                </p>
                <h2>{question.bundle.scenario}</h2>
                <div className={s.setup}>
                  <Markdown>{question.bundle.setup}</Markdown>
                </div>
                <div className={s.parts}>{group.map(renderQuestion)}</div>
              </section>
            );
          })}
        </div>

        {submitted ? (
          <section id="result" tabIndex={-1} className={s.result} aria-label="Quiz result">
            <div>
              <p className={s.origin}>Result · Attempt {attempts.length}</p>
              <p className={s.score}>
                {submitted.score} / {total}
              </p>
              <p className={s.message}>
                {result.skipped > 0 && `${result.skipped} skipped. `}
                {scoreMessage(submitted.score, total, result.skipped)}
              </p>
              {best && (
                <p className={s.origin}>
                  Best score {best.score} / {best.total}
                </p>
              )}
              {missed.length > 0 && (
                <p className={s.missed}>
                  To review:{" "}
                  {missed.map((n) => (
                    <a key={n} href={"#q-" + n} aria-label={"Question " + n}>
                      {n}
                    </a>
                  ))}
                </p>
              )}
            </div>
            <button type="button" className="ui-button quiet" onClick={retry}>
              Retry with a new mix
            </button>
          </section>
        ) : (
          <div className={s.submit}>
            <p id="remaining">
              {missing.length ? (
                <>
                  {missing.length} {missing.length === 1 ? "question needs" : "questions need"} an
                  answer or a skip.{" "}
                  <button type="button" className="ui-link" onClick={() => goTo("q-" + missing[0])}>
                    Go to question {missing[0]}
                  </button>
                </>
              ) : (
                "Ready to check. Answers lock when you do, and skips score zero."
              )}
            </p>
            <button
              type="button"
              className="ui-button"
              disabled={missing.length > 0}
              aria-describedby="remaining"
              onClick={check}
            >
              Check answers
            </button>
          </div>
        )}
      </>
    );
  }

  function origin(question: QuizSessionQuestion) {
    const from = label(question.lectureId);
    return chapter
      ? question.origin === "review"
        ? "Earlier review · " + from
        : "This chapter"
      : from;
  }
  function sectionLink(question: QuizSessionQuestion, number: number) {
    const match = question.sourceRefs[1]?.match(/^(\/chapter\/\d\d)(#[\w-]+)$/);
    return (
      match && (
        <Link
          className="ui-link"
          href={match[1] + "?back=" + encodeURIComponent(path + "#q-" + number) + match[2]}
        >
          Review this section →
        </Link>
      )
    );
  }

  const upcoming = next && chapters.find((c) => c.id === next.chapterId);
  return (
    <main className={s.page} style={{ "--header": chapter ? "52px" : "60px" } as CSSProperties}>
      <Link className={s.back} href="/">
        ← Syllabus
      </Link>
      {chapter && ready && !lessonDone && (
        <p className={s.notice}>
          You haven’t finished this lesson yet. You can still take the quiz.{" "}
          <Link href={"/chapter/" + chapter.nn}>Open the lesson</Link>
        </p>
      )}
      <div className={s.card}>
        <div className={s.head}>
          <span>
            <b>{submitted && session ? "Checked" : chapter ? "Quiz" : "Review quiz"}</b> {count}{" "}
            questions · about {QUIZ_MINUTES} min
          </span>
          <span className={s.code}>
            {chapter
              ? "Ch. " + chapter.nn
              : ready
                ? done.length + (done.length === 1 ? " chapter" : " chapters") + " ready"
                : ""}
          </span>
        </div>
        <div className={s.content}>
          <div className={s.intro}>
            <p className={s.origin}>{chapter ? "Chapter " + chapter.nn : "Cumulative practice"}</p>
            <h1>{chapter ? chapter.topic : "Course review"}</h1>
            <p>{about} Answer from memory. Explanations appear after you check your answers.</p>
          </div>
          {body}
          {chapter && ready && !(failed && best === null) ? (
            <section className={s.next} aria-labelledby="next-title">
              <div>
                <h2 id="next-title">Next activity</h2>
                {best === null ? (
                  <p>Check this quiz to continue. Any score unlocks it.</p>
                ) : (
                  <p>
                    {upcoming
                      ? `Chapter ${upcoming.nn} · ${next.quiz ? "Quiz" : "Lesson"} · ${upcoming.topic}`
                      : "You’ve finished all sixteen chapters."}
                  </p>
                )}
                {best !== null && !submitted && session && (
                  <p className={s.origin}>
                    Your best score is {best.score} / {best.total}. An earlier checked attempt keeps
                    this open.
                  </p>
                )}
              </div>
              {best === null ? (
                <button type="button" className="ui-button" disabled>
                  Continue →
                </button>
              ) : (
                <Link className="ui-button" href={next?.href ?? "/"}>
                  {next ? "Continue" : "Back to the syllabus"} →
                </Link>
              )}
            </section>
          ) : (
            !chapter &&
            session && (
              <div className={s.return}>
                <Link className="ui-button quiet" href="/">
                  Back to the syllabus
                </Link>
              </div>
            )
          )}
        </div>
      </div>
    </main>
  );
}
