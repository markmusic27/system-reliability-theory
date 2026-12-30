import type { Attempt, Chapter, StudyData } from "./types";

export const empty: StudyData = { version: 1, records: {}, attempts: {} };

export function dateHere(d: Date) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}

/** ISO dates are calendar days, so format them without a local time shift. */
export function formatDay(iso: string) {
  return new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** Highest share correct. Attempts differ in length, so each keeps its own total. */
export function bestResult(attempts: readonly Attempt[]) {
  let best: { score: number; total: number } | null = null;
  for (const { spec, submitted } of attempts) {
    if (!submitted) continue;
    const result = { score: submitted.score, total: spec.questions.length };
    if (!best || result.score / result.total > best.score / best.total) best = result;
  }
  return best;
}

const DAILY_CHAPTERS = 2;

export function plan(catalog: Chapter[], data: StudyData, today: string) {
  const chapters = catalog.map((c) => {
    const record = data.records[c.id];
    const runs = data.attempts[c.id] || [];
    const best = bestResult(runs);
    return {
      ...c,
      done: !!record?.done,
      started: !!record?.opened,
      quizStarted: runs.length > 0,
      quizDone: best !== null,
      best,
    };
  });
  const pending = chapters.filter((c) => !c.done || !c.quizDone);
  const nextChapter =
    pending.find((c) => c.done && !c.quizDone) ??
    pending.find((c) => c.id === data.last && c.started) ??
    pending[0];
  const next = nextChapter
    ? {
        chapterId: nextChapter.id,
        quiz: nextChapter.done,
        href: "/chapter/" + nextChapter.nn + (nextChapter.done ? "/quiz" : ""),
      }
    : null;
  const days = [...new Set(catalog.map((c) => c.date))].map((date) => ({
    date,
    chapters: [] as string[],
  }));
  const first = days[0],
    last = days[days.length - 1];
  // Finished work sits on the day its quiz was first submitted.
  for (const c of chapters)
    if (c.done && c.quizDone) {
      const at = Math.min(
        ...data.attempts[c.id].flatMap((r) => (r.submitted ? [r.submitted.at] : [])),
      );
      const date = dateHere(new Date(at));
      const day = date < first.date ? first : (days.find((d) => d.date === date) ?? last);
      day.chapters.push(c.id);
    }
  // Unfinished work goes in order onto days from today, never before its own
  // date. What cannot fit by the last day is counted and shown there.
  let extra = 0,
    j = 0;
  for (const c of pending) {
    if (today < first.date) {
      days.find((d) => d.date === c.date)!.chapters.push(c.id);
      continue;
    }
    while (
      j < days.length &&
      (days[j].date < today || days[j].date < c.date || days[j].chapters.length >= DAILY_CHAPTERS)
    )
      j++;
    if (j === days.length) extra++;
    (days[j] ?? last).chapters.push(c.id);
  }
  for (const d of days) d.chapters.sort();
  // A date with no work left is dropped.
  return { chapters, days: days.filter((d) => d.chapters.length > 0), today, next, extra };
}
