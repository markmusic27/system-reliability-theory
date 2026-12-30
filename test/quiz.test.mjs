import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

import { SYNTHESIS_BANK_ID as SCHEMA_SYNTHESIS_BANK_ID } from "../src/data/quiz-schema.ts";
import {
  POST_LECTURE_CURRENT_QUESTION_COUNT,
  POST_LECTURE_REVIEW_QUESTION_COUNT,
  QUIZ_SESSION_QUESTION_COUNT,
  SYNTHESIS_BANK_ID,
  createGlobalReviewQuizSession,
  createPostLectureQuizSession,
  evaluateQuizSession,
  getQuizQuestionCorrectOptionIds,
  isNumericQuizAnswerCorrect,
  materializeQuizSession,
  parseQuizSessionSpec,
  serializeQuizSessionSpec,
  skipQuizSessionQuestion,
} from "../src/lib/quiz-session.ts";

const SEEDS = 100;

test("numeric grading includes decimal endpoints without relaxing exact answers", () => {
  assert.ok(
    isNumericQuizAnswerCorrect({ correctAnswer: [1.83, 3.52], tolerance: 0.03 }, "1.8, 3.55"),
  );
  assert.ok(isNumericQuizAnswerCorrect({ correctAnswer: 3.52, tolerance: 0.02 }, "3.5"));
  assert.ok(!isNumericQuizAnswerCorrect({ correctAnswer: 3.52, tolerance: 0.02 }, "3.499999"));
  assert.ok(!isNumericQuizAnswerCorrect({ correctAnswer: 0.062, tolerance: 0.0005 }, "0.063"));
  assert.ok(
    !isNumericQuizAnswerCorrect({ correctAnswer: 149, tolerance: 0 }, "149.00000000000003"),
  );
});

test("only percentage questions allow a trailing percent sign, with no rescaling", () => {
  const question = { correctAnswer: 75, tolerance: 0, answerLabel: "percent" };
  for (const input of ["75", "75%", "75 %"]) assert.ok(isNumericQuizAnswerCorrect(question, input));
  assert.ok(isNumericQuizAnswerCorrect({ ...question, answerLabel: "%" }, "75%"));
  for (const input of ["0.75%", "75%%", "%75"])
    assert.ok(!isNumericQuizAnswerCorrect(question, input));
  for (const answerLabel of [undefined, "percentage points", "hours"]) {
    assert.ok(!isNumericQuizAnswerCorrect({ ...question, answerLabel }, "75%"));
  }
});

const catalog = JSON.parse(
  readFileSync(new URL("../src/data/catalog.json", import.meta.url), "utf8"),
);

// A bank that is missing or does not parse is reported by content.test.mjs.
// Here it is skipped by name and left out of later chapters' review pools.
const banks = new Map();
const unavailable = new Map();
for (const { id, nn } of catalog) {
  const file = new URL(`../content/${nn}/quiz.json`, import.meta.url);
  if (!existsSync(file)) {
    unavailable.set(id, `content/${nn}/quiz.json is missing`);
    continue;
  }
  try {
    banks.set(id, JSON.parse(readFileSync(file, "utf8")));
  } catch {
    unavailable.set(id, `content/${nn}/quiz.json does not parse`);
  }
}

function answerEverythingCorrectly(session) {
  return Object.fromEntries(
    session.questions.map((question) => [
      question.key,
      question.answerMode === "numeric"
        ? { kind: "answer", numericValue: [question.correctAnswer].flat().join(", ") }
        : { kind: "answer", optionIds: [...getQuizQuestionCorrectOptionIds(question)] },
    ]),
  );
}

function assertBundlesIntact(session, authored) {
  const seen = new Set();
  for (let index = 0; index < session.questions.length; index += 1) {
    const { bundle, lectureId } = session.questions[index];
    if (!bundle) continue;
    const key = `${lectureId}:${bundle.id}`;
    assert.ok(!seen.has(key), `${key} appears once, in one run`);
    seen.add(key);
    const parts = authored
      .find((bank) => bank.lectureId === lectureId)
      .bundles.find((candidate) => candidate.id === bundle.id).parts;
    assert.deepEqual(
      session.questions.slice(index, index + parts.length).map((question) => question.id),
      parts.map((part) => part.id),
      `${key} keeps its parts adjacent and in order`,
    );
    index += parts.length - 1;
  }
}

function assertSoundSession(session, authored) {
  assert.equal(session.questions.length, QUIZ_SESSION_QUESTION_COUNT);
  assert.equal(
    new Set(session.questions.map((question) => question.key)).size,
    QUIZ_SESSION_QUESTION_COUNT,
    "no duplicate questions",
  );
  assertBundlesIntact(session, authored);

  const spec = parseQuizSessionSpec(serializeQuizSessionSpec(session.spec));
  assert.deepEqual(materializeQuizSession(spec, authored), session);

  const perfect = evaluateQuizSession(session, answerEverythingCorrectly(session));
  assert.equal(perfect.score, QUIZ_SESSION_QUESTION_COUNT);
  assert.equal(perfect.complete, true);

  const skipped = evaluateQuizSession(
    session,
    session.questions.reduce(
      (responses, question) => skipQuizSessionQuestion(responses, session, question.key),
      {},
    ),
  );
  assert.equal(skipped.score, 0);
  assert.equal(skipped.skipped, QUIZ_SESSION_QUESTION_COUNT);
  assert.equal(skipped.complete, true);
}

/** Runs `check` for every seed and names the seed that broke. */
function forEachSeed(prefix, check) {
  for (let index = 0; index < SEEDS; index += 1) {
    const seed = `${prefix}-${index}`;
    try {
      check(seed);
    } catch (error) {
      error.message = `seed ${seed}: ${error.message}`;
      throw error;
    }
  }
}

test("a session has 14 questions, 4 review then 10 current", () => {
  assert.equal(QUIZ_SESSION_QUESTION_COUNT, 14);
  assert.equal(POST_LECTURE_REVIEW_QUESTION_COUNT, 4);
  assert.equal(POST_LECTURE_CURRENT_QUESTION_COUNT, 10);
});

test("the synthesis bank id matches the authoring schema", () => {
  assert.equal(SYNTHESIS_BANK_ID, SCHEMA_SYNTHESIS_BANK_ID);
});

catalog.forEach(({ id, nn }, position) => {
  const skip = unavailable.get(id) ?? false;
  const earlier = catalog
    .slice(0, position)
    .flatMap((chapter) => (banks.has(chapter.id) ? [banks.get(chapter.id)] : []));
  const quizzes = [...earlier, banks.get(id)];

  test(`chapter ${nn}: ${SEEDS} post-lesson sessions`, { skip }, () => {
    const earlierIds = new Set(earlier.map((bank) => bank.lectureId));
    const reviewCount = earlier.length > 0 ? POST_LECTURE_REVIEW_QUESTION_COUNT : 0;
    forEachSeed(`post-${nn}`, (seed) => {
      const session = createPostLectureQuizSession({ quizzes, lectureId: id, seed });
      assertSoundSession(session, quizzes);
      const review = session.questions.slice(0, reviewCount);
      const current = session.questions.slice(reviewCount);
      if (reviewCount) assert.equal(current.length, POST_LECTURE_CURRENT_QUESTION_COUNT);
      assert.ok(
        review.every((item) => item.origin === "review" && earlierIds.has(item.lectureId)),
        "review questions come first and only from earlier chapters",
      );
      assert.ok(
        current.every((item) => item.origin === "current" && item.lectureId === id),
        "the rest come from this chapter",
      );
    });
  });

  test(`chapter ${nn}: ${SEEDS} sessions with nothing to review`, { skip }, () => {
    const alone = [banks.get(id)];
    forEachSeed(`alone-${nn}`, (seed) => {
      const session = createPostLectureQuizSession({ quizzes: alone, lectureId: id, seed });
      assertSoundSession(session, alone);
      assert.ok(session.questions.every((question) => question.origin === "current"));
    });
  });

  test(`chapter ${nn}: ${SEEDS} global review sessions`, { skip }, () => {
    const completedLectureIds = quizzes.map((bank) => bank?.lectureId);
    forEachSeed(`global-${nn}`, (seed) => {
      const session = createGlobalReviewQuizSession({ quizzes, completedLectureIds, seed });
      assertSoundSession(session, quizzes);
      assert.ok(session.questions.every((question) => question.origin === "review"));
    });
  });
});
