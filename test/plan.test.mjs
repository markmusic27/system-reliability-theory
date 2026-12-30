import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { bestResult, dateHere, empty, formatDay, plan } from "../src/lib/plan.ts";
import { QUIZ_MINUTES } from "../src/lib/quiz-session.ts";

const catalog = JSON.parse(
  readFileSync(new URL("../src/data/catalog.json", import.meta.url), "utf8"),
);
const ids = catalog.map((chapter) => chapter.id);
const START = "2026-12-27";
const LAST = "2027-01-06";

const id = (number) => `chapter-${String(number).padStart(2, "0")}`;
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => id(from + i));
const original = (chapter) => catalog.find((entry) => entry.id === chapter).date;
const submitted = (date, score = 9, total = 14) => ({
  spec: { questions: Array(total).fill({}) },
  responses: {},
  submitted: { at: new Date(`${date}T12:00:00`).getTime(), score, missed: [] },
});

/**
 * Study data with whole chapters finished, plus lessons read without a quiz.
 * `on` gives the date each finished chapter's quiz went in, by default its own.
 */
function study({ finished = [], lessonOnly = [], on = original, ...rest } = {}) {
  return {
    ...empty,
    records: Object.fromEntries(
      [...finished, ...lessonOnly].map((chapter) => [chapter, { opened: true, done: true }]),
    ),
    attempts: Object.fromEntries(finished.map((chapter) => [chapter, [submitted(on(chapter))]])),
    ...rest,
  };
}

const layout = (result) => Object.fromEntries(result.days.map((day) => [day.date, day.chapters]));
const dayOf = (result, chapter) => result.days.find((day) => day.chapters.includes(chapter))?.date;

function assertEveryChapterOnce(result) {
  assert.deepEqual(result.days.flatMap((day) => day.chapters).sort(), ids);
}

test("dateHere uses the local calendar date and pads it", () => {
  assert.equal(dateHere(new Date(2026, 11, 26, 0, 0)), "2026-12-26");
  assert.equal(dateHere(new Date(2026, 11, 26, 23, 59, 59)), "2026-12-26");
  assert.equal(dateHere(new Date(2027, 0, 5, 12)), "2027-01-05");
});

test("the catalog times are a lesson plus the quiz", () => {
  assert.ok(catalog.every(({ minutes }) => minutes - QUIZ_MINUTES >= 30));
});

test("formatDay does not shift the calendar day", () => {
  assert.equal(formatDay(START), "Dec 27");
  assert.equal(formatDay(LAST), "Jan 6");
});

test("the default calendar is 11 consecutive dates with five double days", () => {
  const result = plan(catalog, empty, START);
  assert.deepEqual(
    result.days.map((day) => day.date),
    Array.from({ length: 11 }, (_, i) =>
      new Date(Date.UTC(2026, 11, 27 + i)).toISOString().slice(0, 10),
    ),
  );
  assert.equal(result.days.at(-1).date, LAST);
  assert.equal(result.days.filter((day) => day.chapters.length === 2).length, 5);
  assert.equal(result.days.filter((day) => day.chapters.length === 1).length, 6);
  assert.deepEqual(
    result.days.flatMap((day) => day.chapters),
    ids,
  );
  assert.equal(result.extra, 0);
});

test("the next step is the first lesson, then its quiz, then the next lesson", () => {
  assert.deepEqual(plan(catalog, empty, START).next, {
    chapterId: id(1),
    quiz: false,
    href: "/chapter/01",
  });
  assert.deepEqual(plan(catalog, study({ lessonOnly: [id(1)] }), START).next, {
    chapterId: id(1),
    quiz: true,
    href: "/chapter/01/quiz",
  });
  assert.deepEqual(plan(catalog, study({ finished: [id(1)] }), START).next, {
    chapterId: id(2),
    quiz: false,
    href: "/chapter/02",
  });
});

test("a pending quiz comes before any lesson, even one already open", () => {
  const data = study({ lessonOnly: [id(3)], last: id(1) });
  data.records[id(1)] = { opened: true };
  assert.equal(plan(catalog, data, START).next.href, "/chapter/03/quiz");
});

test("an unsubmitted attempt leaves the quiz pending", () => {
  const data = study({ lessonOnly: [id(1)] });
  data.attempts[id(1)] = [{ spec: {}, responses: {} }];
  const result = plan(catalog, data, START);
  assert.equal(result.next.href, "/chapter/01/quiz");
  assert.equal(result.chapters[0].quizStarted, true);
  assert.equal(result.chapters[0].quizDone, false);
  assert.equal(result.chapters[0].best, null);
});

test("the best score survives a weaker or unfinished retry", () => {
  const data = study({ finished: [id(1)] });
  data.attempts[id(1)] = [
    submitted(START, 10),
    submitted("2026-12-29", 4),
    { spec: {}, responses: {} },
  ];
  const [chapter] = plan(catalog, data, START).chapters;
  assert.deepEqual(chapter.best, { score: 10, total: 14 });
  assert.equal(chapter.quizDone, true);
});

test("the best score is the highest share, against that attempt's own length", () => {
  assert.equal(bestResult([]), null);
  assert.equal(bestResult([{ spec: {}, responses: {} }]), null);
  const older = submitted(START, 11, 12);
  assert.deepEqual(bestResult([older, submitted(START, 12)]), { score: 11, total: 12 });
  assert.deepEqual(bestResult([older, submitted(START, 13)]), { score: 13, total: 14 });
});

test("a missed first day moves its chapters to today and shifts the rest", () => {
  const result = plan(catalog, empty, "2026-12-28");
  const days = layout(result);
  assert.equal(days[START], undefined);
  assert.deepEqual(days["2026-12-28"], range(1, 2));
  assert.deepEqual(days["2026-12-29"], range(3, 4));
  assert.equal(result.extra, 0);
  assertEveryChapterOnce(result);
});

test("a finished chapter shows on the local date of its first submitted quiz", () => {
  const data = study({ finished: [id(1), id(3)], on: () => "2026-12-28" });
  data.attempts[id(1)] = [
    { spec: {}, responses: {} },
    submitted("2026-12-27", 3),
    submitted("2026-12-29", 12),
  ];
  const result = plan(catalog, data, "2026-12-29");
  assert.equal(dayOf(result, id(1)), "2026-12-27");
  assert.equal(dayOf(result, id(3)), "2026-12-28");
  assert.equal(dayOf(result, id(2)), "2026-12-29");
  assertEveryChapterOnce(result);
});

test("completion dates outside the calendar clamp to its first and last day", () => {
  const finished = [id(5), id(6)];
  const on = (chapter) => (chapter === id(5) ? "2026-12-20" : "2027-02-01");
  const result = plan(catalog, study({ finished, on }), "2027-02-01");
  assert.equal(dayOf(result, id(5)), START);
  assert.equal(dayOf(result, id(6)), LAST);
});

test("work finished on schedule leaves the calendar as it was", () => {
  const result = plan(catalog, study({ finished: range(1, 5) }), "2026-12-30");
  assert.deepEqual(result.days, plan(catalog, empty, START).days);
});

test("chapters finished today count against today's cap", () => {
  const one = plan(catalog, study({ finished: [id(1)], on: () => "2026-12-28" }), "2026-12-28");
  assert.deepEqual(layout(one)["2026-12-28"], range(1, 2));
  assert.deepEqual(layout(one)["2026-12-29"], range(3, 4));

  const two = plan(catalog, study({ finished: range(1, 2), on: () => "2026-12-28" }), "2026-12-28");
  assert.deepEqual(layout(two)["2026-12-28"], range(1, 2));
  assert.deepEqual(layout(two)["2026-12-29"], range(3, 4));

  const three = plan(
    catalog,
    study({ finished: range(1, 3), on: () => "2026-12-28" }),
    "2026-12-28",
  );
  assert.deepEqual(layout(three)["2026-12-28"], range(1, 3));
  assert.deepEqual(layout(three)["2026-12-29"], range(4, 5));
});

test("a chapter whose quiz is still pending moves with the unfinished work", () => {
  const data = study({ finished: [id(1)], lessonOnly: [id(2)] });
  const result = plan(catalog, data, "2026-12-28");
  assert.equal(dayOf(result, id(2)), "2026-12-28");
  assert.equal(result.next.href, "/chapter/02/quiz");
});

test("catching up keeps order, a cap of two a day and never moves work earlier", () => {
  for (let done = 0; done <= 16; done += 1) {
    for (let day = 0; day <= 10; day += 1) {
      const today = new Date(Date.UTC(2026, 11, 27 + day)).toISOString().slice(0, 10);
      const where = `${done} finished on ${today}`;
      const finished = ids.slice(0, done);
      const on = (chapter) => (original(chapter) < today ? original(chapter) : today);
      const result = plan(catalog, study({ finished, on }), today);
      assertEveryChapterOnce(result);
      for (const chapter of finished) assert.equal(dayOf(result, chapter), on(chapter), where);

      const pending = ids.slice(done);
      const dates = pending.map((chapter) => dayOf(result, chapter));
      assert.deepEqual(dates, [...dates].sort(), where);
      pending.forEach((chapter, i) => {
        assert.ok(dates[i] >= today && dates[i] >= original(chapter), where);
      });
      // Only chapters counted in extra may take a day past two, on the last day.
      const placed = pending.slice(0, pending.length - result.extra);
      const overflow = pending.slice(placed.length);
      assert.ok(
        overflow.every((chapter) => dayOf(result, chapter) === LAST),
        where,
      );
      for (const { chapters } of result.days) {
        if (!chapters.some((chapter) => placed.includes(chapter))) continue;
        assert.ok(chapters.filter((chapter) => !overflow.includes(chapter)).length <= 2, where);
      }
    }
  }
});

test("finishing early shows the work when it was done and leaves no next step", () => {
  const ahead = plan(catalog, study({ finished: range(1, 5), on: () => START }), START);
  assert.equal(ahead.next.href, "/chapter/06");
  assert.deepEqual(layout(ahead)[START], range(1, 5));
  assert.equal(dayOf(ahead, id(6)), "2026-12-30");

  const result = plan(catalog, study({ finished: ids, on: () => "2026-12-30" }), "2026-12-30");
  assert.equal(result.next, null);
  assert.equal(result.extra, 0);
  assert.deepEqual(layout(result), { "2026-12-30": ids });
  assert.ok(result.chapters.every((chapter) => chapter.done && chapter.quizDone));
});

test("chapters finished ahead free their slots", () => {
  const finished = [...range(1, 10), id(15), id(16)];
  const on = (chapter) => (original(chapter) < "2027-01-03" ? original(chapter) : "2027-01-02");
  const result = plan(catalog, study({ finished, on }), "2027-01-04");
  assert.equal(result.extra, 0);
  assert.deepEqual(layout(result)["2027-01-04"], range(11, 12));
  assert.deepEqual(layout(result)["2027-01-05"], range(13, 14));
});

test("chapters that cannot fit are counted and shown on the last day", () => {
  // Seven dates remain from Dec 31, so 14 of the 16 chapters fit.
  const result = plan(catalog, empty, "2026-12-31");
  assert.equal(result.extra, 2);
  assert.deepEqual(layout(result)[LAST], range(13, 16));
  assert.ok(result.days.slice(0, -1).every((day) => day.chapters.length === 2));

  // Eight dates remain from Dec 30, so all 16 fit.
  const eight = plan(catalog, empty, "2026-12-30");
  assert.equal(eight.extra, 0);
  assert.deepEqual(layout(eight)[LAST], range(15, 16));

  const lastDay = plan(catalog, empty, LAST);
  assert.equal(lastDay.extra, 14);
  assert.deepEqual(layout(lastDay), { [LAST]: ids });
});

test("before the calendar starts the catalog dates stand", () => {
  const result = plan(catalog, empty, "2026-12-20");
  assert.deepEqual(result.days, plan(catalog, empty, START).days);
  assert.equal(result.extra, 0);
  assert.equal(result.next.href, "/chapter/01");
});

test("after the calendar ends all unfinished work is extra, on the last day", () => {
  const result = plan(catalog, study({ finished: range(1, 10) }), "2027-01-07");
  assert.equal(result.extra, 6);
  assert.deepEqual(layout(result)[LAST], range(11, 16));
  assertEveryChapterOnce(result);

  // On the last day itself only two of the six unfinished chapters fit.
  const onLast = plan(catalog, study({ finished: range(1, 10) }), LAST);
  assert.equal(onLast.extra, 4);
  assert.deepEqual(layout(onLast)[LAST], range(11, 16));
});
