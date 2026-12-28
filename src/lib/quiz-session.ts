import type {
  LectureQuizBundle,
  LectureQuizDifficulty,
  LectureQuizOption,
  LectureQuizQuestion,
} from "@/data/quiz-schema";

export const QUIZ_SESSION_VERSION = 3 as const;
export const QUIZ_SESSION_QUESTION_COUNT = 14 as const;
export const POST_LECTURE_CURRENT_QUESTION_COUNT = 10 as const;
export const POST_LECTURE_REVIEW_QUESTION_COUNT = 4 as const;
/** Planned time for one session. A chapter's catalog minutes include it. */
export const QUIZ_MINUTES = 30;

/**
 * Mirrors SYNTHESIS_BANK_ID in @/data/quiz-schema. It is duplicated because
 * this module must stay importable from plain Node tests, which cannot resolve
 * the "@/" alias. `quiz-session.test.mjs` asserts the two stay equal.
 */
export const SYNTHESIS_BANK_ID = "synthesis";

export type QuizSessionKind = "post-lecture" | "global-review";
export type QuizSessionQuestionOrigin = "current" | "review";

type QuizSessionRequirement = {
  /** Present on synthesis items: every listed lecture must already be covered. */
  requiresLectureIds?: readonly string[];
};

export type QuizSessionOptionSource = LectureQuizOption;
export type QuizSessionQuestionSource = LectureQuizQuestion & QuizSessionRequirement;
export type QuizSessionBundleSource = LectureQuizBundle & QuizSessionRequirement;

export type QuizSessionBank = {
  lectureId: string;
  questions: readonly QuizSessionQuestionSource[];
  bundles?: readonly QuizSessionBundleSource[];
};

/** Bundle context copied onto each part so the runner can group and label it. */
export type QuizSessionBundleContext = {
  id: string;
  scenario: string;
  setup: string;
  concept: string;
  difficulty: LectureQuizDifficulty;
  partIndex: number;
  partCount: number;
};

type QuizSessionQuestionReferenceBase = {
  lectureId: string;
  questionId: string;
  origin: QuizSessionQuestionOrigin;
};

export type QuizSessionQuestionReference = QuizSessionQuestionReferenceBase &
  (
    | {
        answerMode: "single" | "multiple";
        correctOptionIds: readonly string[];
        optionIds: readonly string[];
        correctAnswer?: never;
        tolerance?: never;
      }
    | {
        answerMode: "numeric";
        correctAnswer: number | readonly number[];
        tolerance: number;
        optionIds?: never;
        correctOptionIds?: never;
      }
  );

/**
 * The persistable identity of a generated quiz session. It records the exact
 * questions and option order so a reload is stable even if the sampler later
 * changes. Question and option copy remains canonical in the authored banks.
 */
export type QuizSessionSpec = {
  version: typeof QUIZ_SESSION_VERSION;
  sessionId: string;
  kind: QuizSessionKind;
  seed: string;
  targetLectureId: string | null;
  questions: readonly QuizSessionQuestionReference[];
};

type QuizSessionFields = {
  key: string;
  lectureId: string;
  origin: QuizSessionQuestionOrigin;
  bundle: QuizSessionBundleContext | null;
};

/**
 * A bank question placed in a session. For option questions `options` is
 * rewritten into this session's displayed order; numeric questions keep no
 * options at all, so always read them through `getQuizQuestionOptions`.
 */
export type QuizSessionQuestion = QuizSessionQuestionSource & QuizSessionFields;

type NumericQuestionSource = Extract<
  QuizSessionQuestionSource,
  { answerMode: "numeric" }
>;
type OptionQuestionSource = Exclude<
  QuizSessionQuestionSource,
  { answerMode: "numeric" }
>;

export type QuizSession = {
  spec: QuizSessionSpec;
  questions: readonly QuizSessionQuestion[];
};

export type QuizSessionResponse =
  | { kind: "answer"; optionIds: readonly string[]; numericValue?: never }
  | { kind: "answer"; numericValue: string; optionIds?: never }
  | {
      kind: "skipped";
      previousOptionIds?: readonly string[];
      previousNumericValue?: string;
    };

export type QuizSessionResponseMap = Record<string, QuizSessionResponse>;

export type QuizSessionEvaluation = {
  score: number;
  total: number;
  answered: number;
  skipped: number;
  responded: number;
  complete: boolean;
  missingQuestionKeys: string[];
  correctness: Record<string, boolean | null>;
};

type SelectedQuestion = {
  lectureId: string;
  origin: QuizSessionQuestionOrigin;
  question: QuizSessionQuestionSource;
  bundle: QuizSessionBundleContext | null;
};

const UNSAFE_RECORD_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const MAX_STORED_SEED_LENGTH = 256;
const MAX_NUMERIC_RESPONSE_LENGTH = 256;
const MAX_NUMERIC_ANSWER_LENGTH = 32;
const DEFAULT_NUMERIC_TOLERANCE = 1e-6;
const QUIZ_OPTION_COUNT = 4;
const MIN_BUNDLE_PARTS = 2;
const MAX_BUNDLE_PARTS = 4;
const REVIEW_BLOCK_MAX_BUNDLE_PARTS = 2;
const DIFFICULTIES = ["foundation", "exam", "challenge"] as const;

/** Roughly 40% numeric, 20% select-all, and single-select for the rest. */
const NUMERIC_SHARE = 0.4;
const MULTIPLE_SHARE = 0.2;

export function isNumericAnswerQuestion<T extends QuizSessionQuestionSource>(
  question: T,
): question is T & { answerMode: "numeric" } {
  return question.answerMode === "numeric";
}

export function isMultipleAnswerQuestion<T extends QuizSessionQuestionSource>(
  question: T,
): question is T & { answerMode: "multiple" } {
  return question.answerMode === "multiple";
}

export function getQuizQuestionAnswerMode(
  question: QuizSessionQuestionSource,
): "single" | "multiple" | "numeric" {
  return question.answerMode ?? "single";
}

export function getQuizQuestionCorrectOptionIds(
  question: QuizSessionQuestionSource,
): readonly string[] {
  if (question.answerMode === "numeric") return [];
  return question.answerMode === "multiple"
    ? question.correctOptionIds
    : [question.correctOptionId];
}

export function getQuizQuestionOptions(
  question: QuizSessionQuestionSource,
): readonly QuizSessionOptionSource[] {
  return question.answerMode === "numeric" ? [] : question.options;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizedId(value: unknown) {
  if (typeof value !== "string") return null;
  const id = value.trim();
  return id && !UNSAFE_RECORD_KEYS.has(id) ? id : null;
}

function normalizedSeed(value: unknown) {
  if (typeof value !== "string") return null;
  const seed = value.trim();
  return seed && seed.length <= MAX_STORED_SEED_LENGTH ? seed : null;
}

function normalizedFiniteNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function normalizedCorrectAnswer(value: unknown): number | number[] | null {
  if (Array.isArray(value)) {
    if (value.length === 0 || value.length > MAX_NUMERIC_ANSWER_LENGTH) return null;
    const entries = value.map(normalizedFiniteNumber);
    return entries.some((entry) => entry === null) ? null : (entries as number[]);
  }
  return normalizedFiniteNumber(value);
}

function normalizedTolerance(value: unknown) {
  if (value === undefined) return DEFAULT_NUMERIC_TOLERANCE;
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

function expectedNumericAnswers(
  answer: number | readonly number[],
): readonly number[] {
  return Array.isArray(answer) ? answer : [answer as number];
}

function parseNumericToken(token: string) {
  const trimmed = token.trim();
  const fraction = trimmed.match(
    /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*\/\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)$/i,
  );
  if (fraction) {
    const numerator = Number(fraction[1]);
    const denominator = Number(fraction[2]);
    const value = numerator / denominator;
    return denominator !== 0 && Number.isFinite(value) ? value : null;
  }
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

/** Accepts "2", "-1/3", "1.5, -0.4", "[1.5 -0.4]", and "(1.5; -0.4)". */
export function parseNumericQuizAnswer(value: string, answerLabel?: string): number[] | null {
  if (typeof value !== "string") return null;
  const percent = answerLabel === "percent" || answerLabel === "%";
  const normalized = percent ? value.trim().replace(/\s*%$/, "") : value.trim();
  if (!normalized || normalized.length > MAX_NUMERIC_RESPONSE_LENGTH) return null;
  const unwrapped = normalized
    .replace(/^[[(<{]\s*/, "")
    .replace(/\s*[\])>}]$/, "")
    .trim();
  if (!unwrapped) return null;
  const tokens = /[,;]/.test(unwrapped)
    ? unwrapped.split(/[,;]/)
    : unwrapped.split(/\s+/);
  if (tokens.length > MAX_NUMERIC_ANSWER_LENGTH) return null;
  const values = tokens.map(parseNumericToken);
  return values.some((entry) => entry === null) ? null : (values as number[]);
}

export function formatNumericQuizAnswer(answer: number | readonly number[]) {
  return Array.isArray(answer) ? `(${answer.join(", ")})` : String(answer);
}

export function isNumericQuizAnswerCorrect(
  question: Pick<
    Extract<LectureQuizQuestion, { answerMode: "numeric" }>,
    "correctAnswer" | "tolerance" | "answerLabel"
  >,
  value: string,
) {
  const parsed = parseNumericQuizAnswer(value, question.answerLabel);
  if (!parsed) return false;
  const expected = expectedNumericAnswers(question.correctAnswer);
  if (parsed.length !== expected.length) return false;
  const tolerance = question.tolerance ?? DEFAULT_NUMERIC_TOLERANCE;
  return expected.every((target, index) => {
    const actual = parsed[index];
    if (tolerance === 0) return actual === target;
    const roundoff = Number.EPSILON * Math.max(Math.abs(actual), Math.abs(target), tolerance);
    return Math.abs(actual - target) <= tolerance + roundoff;
  });
}

/** FNV-1a over UTF-16 code units, kept unsigned for cross-runtime stability. */
export function hashQuizSessionSeed(value: string) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function seededRandom(seed: string) {
  let state = hashQuizSessionSeed(seed);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function shuffleQuizValues<T>(values: readonly T[], seed: string): T[] {
  const shuffled = [...values];
  const random = seededRandom(seed);
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

function questionKey(lectureId: string, questionId: string) {
  return `${lectureId}:${questionId}`;
}

function requireValidQuestion(key: string, question: QuizSessionQuestionSource) {
  if (
    !DIFFICULTIES.includes(question.difficulty as LectureQuizDifficulty) ||
    !Array.isArray(question.sourceRefs) ||
    question.sourceRefs.length === 0 ||
    question.sourceRefs.some(
      (sourceRef) => typeof sourceRef !== "string" || !sourceRef.trim(),
    )
  ) {
    throw new Error(`Quiz question ${key} is missing valid audit metadata.`);
  }

  const answerMode = getQuizQuestionAnswerMode(question);
  if (answerMode === "numeric") {
    if (
      normalizedCorrectAnswer(question.correctAnswer) === null ||
      normalizedTolerance(question.tolerance) === null
    ) {
      throw new Error(`Quiz question ${key} has an invalid numeric answer.`);
    }
    return;
  }

  const options = getQuizQuestionOptions(question);
  if (options.length !== QUIZ_OPTION_COUNT) {
    throw new Error(
      `Quiz question ${key} must provide exactly ${QUIZ_OPTION_COUNT} options.`,
    );
  }
  const optionIds = options.map((option) => option.id);
  if (
    optionIds.some((optionId) => !normalizedId(optionId)) ||
    new Set(optionIds).size !== optionIds.length
  ) {
    throw new Error(`Quiz question ${key} has invalid or duplicate option IDs.`);
  }

  const correctOptionIds = getQuizQuestionCorrectOptionIds(question);
  // A select-all may key to zero options ("none of these apply"), which the
  // released exam did once. Single-select always keys to exactly one.
  const minimumCorrectOptions = answerMode === "multiple" ? 0 : 1;
  const maximumCorrectOptions =
    answerMode === "multiple" ? QUIZ_OPTION_COUNT : 1;
  if (
    correctOptionIds.length < minimumCorrectOptions ||
    correctOptionIds.length > maximumCorrectOptions ||
    new Set(correctOptionIds).size !== correctOptionIds.length ||
    correctOptionIds.some((optionId) => !optionIds.includes(optionId))
  ) {
    throw new Error(`Quiz question ${key} has invalid correct options.`);
  }
}

function requireUniqueQuestions(banks: readonly QuizSessionBank[]) {
  const lectureIds = new Set<string>();
  const questionKeys = new Set<string>();

  for (const bank of banks) {
    if (!normalizedId(bank.lectureId) || lectureIds.has(bank.lectureId)) {
      throw new Error(
        `Quiz bank has an invalid or duplicate lecture ID: ${bank.lectureId}`,
      );
    }
    lectureIds.add(bank.lectureId);

    const register = (question: QuizSessionQuestionSource) => {
      const key = questionKey(bank.lectureId, question.id);
      if (!normalizedId(question.id) || questionKeys.has(key)) {
        throw new Error(`Quiz bank has an invalid or duplicate question: ${key}`);
      }
      questionKeys.add(key);
      requireValidQuestion(key, question);
    };

    for (const question of bank.questions) register(question);

    for (const bundle of bank.bundles ?? []) {
      const bundleKey = questionKey(bank.lectureId, bundle.id);
      if (
        !normalizedId(bundle.id) ||
        !bundle.setup.trim() ||
        !bundle.scenario.trim() ||
        !DIFFICULTIES.includes(bundle.difficulty) ||
        bundle.sourceRefs.length === 0
      ) {
        throw new Error(`Quiz bundle ${bundleKey} is missing required fields.`);
      }
      if (
        bundle.parts.length < MIN_BUNDLE_PARTS ||
        bundle.parts.length > MAX_BUNDLE_PARTS
      ) {
        throw new Error(
          `Quiz bundle ${bundleKey} must have ${MIN_BUNDLE_PARTS}-${MAX_BUNDLE_PARTS} parts.`,
        );
      }
      for (const part of bundle.parts) register(part);
    }
  }
}

function bankCandidates(
  bank: QuizSessionBank,
  origin: QuizSessionQuestionOrigin,
  coveredLectureIds: ReadonlySet<string> | null,
) {
  const eligible = (item: QuizSessionRequirement) =>
    !item.requiresLectureIds ||
    !coveredLectureIds ||
    item.requiresLectureIds.every((lectureId) => coveredLectureIds.has(lectureId));

  const atoms: SelectedQuestion[] = bank.questions
    .filter(eligible)
    .map((question) => ({
      lectureId: bank.lectureId,
      origin,
      question,
      bundle: null,
    }));

  const bundles: SelectedQuestion[][] = (bank.bundles ?? [])
    .filter(eligible)
    .map((bundle) =>
      bundle.parts.map((part, partIndex) => ({
        lectureId: bank.lectureId,
        origin,
        question: part,
        bundle: {
          id: bundle.id,
          scenario: bundle.scenario,
          setup: bundle.setup,
          concept: bundle.concept,
          difficulty: bundle.difficulty,
          partIndex,
          partCount: bundle.parts.length,
        },
      })),
    );

  return { atoms, bundles };
}

function sampleQuestions(
  questions: readonly SelectedQuestion[],
  count: number,
  seed: string,
) {
  if (questions.length < count) {
    throw new Error(
      `Quiz session needs ${count} questions but only ${questions.length} are available.`,
    );
  }
  return shuffleQuizValues(questions, seed).slice(0, count);
}

function desiredModeCounts(count: number) {
  const numeric = Math.round(count * NUMERIC_SHARE);
  const multiple = Math.round(count * MULTIPLE_SHARE);
  return { single: count - numeric - multiple, multiple, numeric };
}

function sampleAtomsByAnswerMode(
  atoms: readonly SelectedQuestion[],
  count: number,
  seed: string,
) {
  if (atoms.length < count) {
    throw new Error(
      `Quiz session needs ${count} questions but only ${atoms.length} are available.`,
    );
  }
  const desired = desiredModeCounts(count);
  const selected: SelectedQuestion[] = [];
  const selectedKeys = new Set<string>();

  for (const mode of ["single", "multiple", "numeric"] as const) {
    const candidates = atoms.filter(
      (candidate) => getQuizQuestionAnswerMode(candidate.question) === mode,
    );
    for (const candidate of sampleQuestions(
      candidates,
      Math.min(desired[mode], candidates.length),
      `${seed}:answer-mode:${mode}`,
    )) {
      selected.push(candidate);
      selectedKeys.add(questionKey(candidate.lectureId, candidate.question.id));
    }
  }

  if (selected.length < count) {
    const remaining = atoms.filter(
      (candidate) =>
        !selectedKeys.has(questionKey(candidate.lectureId, candidate.question.id)),
    );
    selected.push(
      ...sampleQuestions(
        remaining,
        count - selected.length,
        `${seed}:answer-mode:fallback`,
      ),
    );
  }

  return shuffleQuizValues(selected, `${seed}:answer-mode:final`);
}

/**
 * Fills one contiguous block of the session. At most one bundle enters a block,
 * and it never consumes the whole block, so every block keeps standalone
 * questions around the multi-part problem.
 */
function sampleBlock(
  pools: readonly {
    atoms: readonly SelectedQuestion[];
    bundles: readonly SelectedQuestion[][];
  }[],
  count: number,
  seed: string,
  maxBundleParts = count - 1,
) {
  const atoms = pools.flatMap((pool) => pool.atoms);
  const bundles = pools
    .flatMap((pool) => pool.bundles)
    .filter((bundle) => bundle.length <= Math.min(maxBundleParts, count - 1));
  const chosenBundle =
    bundles.length > 0
      ? shuffleQuizValues(bundles, `${seed}:bundle`).find(
          (bundle) => atoms.length >= count - bundle.length,
        ) ?? null
      : null;
  const bundleSize = chosenBundle?.length ?? 0;
  const sampledAtoms = sampleAtomsByAnswerMode(
    atoms,
    count - bundleSize,
    `${seed}:atoms`,
  );
  if (!chosenBundle) return sampledAtoms;

  const insertAt = Math.floor(
    seededRandom(`${seed}:bundle-position`)() * (sampledAtoms.length + 1),
  );
  return [
    ...sampledAtoms.slice(0, insertAt),
    ...chosenBundle,
    ...sampledAtoms.slice(insertAt),
  ];
}

const CORRECT_POSITION_COMBINATIONS: Record<number, readonly (readonly number[])[]> = {
  0: [[]],
  1: [[0], [1], [2], [3]],
  2: [
    [0, 1],
    [0, 2],
    [0, 3],
    [1, 2],
    [1, 3],
    [2, 3],
  ],
  3: [
    [0, 1, 2],
    [0, 1, 3],
    [0, 2, 3],
    [1, 2, 3],
  ],
  4: [[0, 1, 2, 3]],
};

function targetCorrectPositionCounts(
  totalCorrectOptions: number,
  seed: string,
  kind: QuizSessionKind,
  targetLectureId: string | null,
) {
  const base = Math.floor(totalCorrectOptions / QUIZ_OPTION_COUNT);
  const targets = [base, base, base, base];
  const remainderPositions = shuffleQuizValues(
    [0, 1, 2, 3],
    `${seed}:correct-position-remainder:${kind}:${targetLectureId ?? "all"}`,
  );
  for (
    let index = 0;
    index < totalCorrectOptions % QUIZ_OPTION_COUNT;
    index += 1
  ) {
    targets[remainderPositions[index]] += 1;
  }
  return targets;
}

/**
 * Spreads correct options evenly over the four displayed rows so position is
 * never a tell. Numeric questions have no options and are skipped entirely.
 */
function assignCorrectPositions(
  optionQuestions: readonly SelectedQuestion[],
  seed: string,
  kind: QuizSessionKind,
  targetLectureId: string | null,
) {
  const correctCounts = optionQuestions.map(
    ({ question }) => getQuizQuestionCorrectOptionIds(question).length,
  );
  const totalCorrectOptions = correctCounts.reduce(
    (total, count) => total + count,
    0,
  );
  const targets = targetCorrectPositionCounts(
    totalCorrectOptions,
    seed,
    kind,
    targetLectureId,
  );
  const assignment: number[][] = [];

  function search(questionIndex: number, remaining: readonly number[]): boolean {
    if (questionIndex === optionQuestions.length) {
      return remaining.every((count) => count === 0);
    }

    const selected = optionQuestions[questionIndex];
    const candidates = shuffleQuizValues(
      CORRECT_POSITION_COMBINATIONS[correctCounts[questionIndex]],
      `${seed}:correct-position-mask:${questionIndex}:${selected.lectureId}:${selected.question.id}`,
    );
    const remainingRows = optionQuestions.length - questionIndex - 1;

    for (const candidate of candidates) {
      const nextRemaining = [...remaining];
      let valid = true;
      for (const position of candidate) {
        nextRemaining[position] -= 1;
        if (nextRemaining[position] < 0) valid = false;
      }
      // Each remaining question can add at most one correct option per row.
      if (!valid || nextRemaining.some((count) => count > remainingRows)) continue;
      assignment[questionIndex] = [...candidate];
      if (search(questionIndex + 1, nextRemaining)) return true;
    }

    assignment.length = questionIndex;
    return false;
  }

  if (!search(0, targets)) {
    throw new Error("Could not balance correct quiz options across A, B, C, and D.");
  }
  return assignment;
}

function arrangeOptions(
  selected: SelectedQuestion,
  correctPositions: readonly number[],
  seed: string,
) {
  const key = questionKey(selected.lectureId, selected.question.id);
  const options = getQuizQuestionOptions(selected.question);
  const correctOptionIds = new Set(
    getQuizQuestionCorrectOptionIds(selected.question),
  );
  const correctOptions = shuffleQuizValues(
    options.filter((option) => correctOptionIds.has(option.id)),
    `${seed}:correct-options:${key}`,
  );
  const distractors = shuffleQuizValues(
    options.filter((option) => !correctOptionIds.has(option.id)),
    `${seed}:distractors:${key}`,
  );
  if (correctOptions.length !== correctPositions.length) {
    throw new Error(`Quiz question ${key} has invalid correct options.`);
  }

  const correctPositionSet = new Set(correctPositions);
  let correctIndex = 0;
  let distractorIndex = 0;
  return Array.from({ length: QUIZ_OPTION_COUNT }, (_, position) =>
    correctPositionSet.has(position)
      ? correctOptions[correctIndex++]
      : distractors[distractorIndex++],
  );
}

function specIdentity(
  kind: QuizSessionKind,
  targetLectureId: string | null,
  seed: string,
  questions: readonly QuizSessionQuestionReference[],
) {
  const identity = JSON.stringify({
    version: QUIZ_SESSION_VERSION,
    kind,
    targetLectureId,
    seed,
    questions,
  });
  return `quiz-session-v${QUIZ_SESSION_VERSION}-${hashQuizSessionSeed(identity)
    .toString(16)
    .padStart(8, "0")}`;
}

function questionReference(
  question: QuizSessionQuestion,
): QuizSessionQuestionReference {
  const shared = {
    lectureId: question.lectureId,
    questionId: question.id,
    origin: question.origin,
  };
  if (question.answerMode === "numeric") {
    return {
      ...shared,
      answerMode: "numeric",
      correctAnswer: question.correctAnswer,
      tolerance: question.tolerance ?? DEFAULT_NUMERIC_TOLERANCE,
    };
  }
  return {
    ...shared,
    answerMode: question.answerMode === "multiple" ? "multiple" : "single",
    correctOptionIds: getQuizQuestionCorrectOptionIds(question),
    optionIds: question.options.map((option) => option.id),
  };
}

function buildSession(
  kind: QuizSessionKind,
  targetLectureId: string | null,
  seed: string,
  selectedQuestions: readonly SelectedQuestion[],
): QuizSession {
  if (selectedQuestions.length !== QUIZ_SESSION_QUESTION_COUNT) {
    throw new Error(
      `Quiz sessions require exactly ${QUIZ_SESSION_QUESTION_COUNT} questions.`,
    );
  }

  const optionQuestions = selectedQuestions.filter(
    (selected) => !isNumericAnswerQuestion(selected.question),
  );
  const correctPositions = assignCorrectPositions(
    optionQuestions,
    seed,
    kind,
    targetLectureId,
  );
  const positionsByKey = new Map(
    optionQuestions.map((selected, index) => [
      questionKey(selected.lectureId, selected.question.id),
      correctPositions[index],
    ]),
  );

  const questions = selectedQuestions.map((selected) => {
    const key = questionKey(selected.lectureId, selected.question.id);
    const fields: QuizSessionFields = {
      key,
      lectureId: selected.lectureId,
      origin: selected.origin,
      bundle: selected.bundle,
    };
    if (isNumericAnswerQuestion(selected.question)) {
      return { ...(selected.question as NumericQuestionSource), ...fields };
    }
    return {
      ...(selected.question as OptionQuestionSource),
      ...fields,
      options: arrangeOptions(selected, positionsByKey.get(key)!, seed),
    };
  });

  const references = questions.map(questionReference);
  const spec: QuizSessionSpec = {
    version: QUIZ_SESSION_VERSION,
    sessionId: specIdentity(kind, targetLectureId, seed, references),
    kind,
    seed,
    targetLectureId,
    questions: references,
  };

  return { spec, questions };
}

function lectureBanksOf(banks: readonly QuizSessionBank[]) {
  return banks.filter((bank) => bank.lectureId !== SYNTHESIS_BANK_ID);
}

function synthesisBankOf(banks: readonly QuizSessionBank[]) {
  return banks.find((bank) => bank.lectureId === SYNTHESIS_BANK_ID);
}

export function createPostLectureQuizSession({
  quizzes,
  lectureId,
  seed,
}: {
  quizzes: readonly QuizSessionBank[];
  lectureId: string;
  seed: string;
}): QuizSession {
  requireUniqueQuestions(quizzes);
  const normalizedSessionSeed = normalizedSeed(seed);
  if (!normalizedSessionSeed) throw new Error("Quiz session seed must be non-empty.");

  const lectureBanks = lectureBanksOf(quizzes);
  const currentIndex = lectureBanks.findIndex(
    (quiz) => quiz.lectureId === lectureId,
  );
  if (currentIndex < 0) throw new Error(`Unknown lecture quiz: ${lectureId}`);

  const coveredLectureIds = new Set(
    lectureBanks.slice(0, currentIndex + 1).map((quiz) => quiz.lectureId),
  );
  const currentPool = bankCandidates(
    lectureBanks[currentIndex],
    "current",
    coveredLectureIds,
  );

  if (currentIndex === 0) {
    return buildSession(
      "post-lecture",
      lectureId,
      normalizedSessionSeed,
      sampleBlock(
        [currentPool],
        QUIZ_SESSION_QUESTION_COUNT,
        `${normalizedSessionSeed}:current:${lectureId}`,
      ),
    );
  }

  const synthesis = synthesisBankOf(quizzes);
  const reviewPools = [
    ...lectureBanks
      .slice(0, currentIndex)
      .map((quiz) => bankCandidates(quiz, "review", coveredLectureIds)),
    ...(synthesis ? [bankCandidates(synthesis, "review", coveredLectureIds)] : []),
  ];

  // Keep the pedagogical boundary stable: review retrieval comes first, then
  // the block that consolidates the lecture just completed. The review block
  // caps bundles at two parts so spaced retrieval still spans several sources.
  return buildSession("post-lecture", lectureId, normalizedSessionSeed, [
    ...sampleBlock(
      reviewPools,
      POST_LECTURE_REVIEW_QUESTION_COUNT,
      `${normalizedSessionSeed}:review:${lectureId}`,
      REVIEW_BLOCK_MAX_BUNDLE_PARTS,
    ),
    ...sampleBlock(
      [currentPool],
      POST_LECTURE_CURRENT_QUESTION_COUNT,
      `${normalizedSessionSeed}:current:${lectureId}`,
    ),
  ]);
}

export function createGlobalReviewQuizSession({
  quizzes,
  completedLectureIds,
  seed,
}: {
  quizzes: readonly QuizSessionBank[];
  completedLectureIds: readonly string[];
  seed: string;
}): QuizSession {
  requireUniqueQuestions(quizzes);
  const normalizedSessionSeed = normalizedSeed(seed);
  if (!normalizedSessionSeed) throw new Error("Quiz session seed must be non-empty.");

  const completed = new Set(completedLectureIds);
  const synthesis = synthesisBankOf(quizzes);
  const pools = [
    ...lectureBanksOf(quizzes)
      .filter((quiz) => completed.has(quiz.lectureId))
      .map((quiz) => bankCandidates(quiz, "review", completed)),
    ...(synthesis ? [bankCandidates(synthesis, "review", completed)] : []),
  ];

  return buildSession(
    "global-review",
    null,
    normalizedSessionSeed,
    sampleBlock(
      pools,
      QUIZ_SESSION_QUESTION_COUNT,
      `${normalizedSessionSeed}:global-review`,
    ),
  );
}

function normalizeQuestionReference(
  value: unknown,
): QuizSessionQuestionReference | null {
  if (!isRecord(value)) return null;
  const lectureId = normalizedId(value.lectureId);
  const questionId = normalizedId(value.questionId);
  const origin = value.origin;
  if (
    !lectureId ||
    !questionId ||
    (origin !== "current" && origin !== "review")
  ) {
    return null;
  }
  const shared = { lectureId, questionId, origin: origin as QuizSessionQuestionOrigin };

  if (value.answerMode === "numeric") {
    const correctAnswer = normalizedCorrectAnswer(value.correctAnswer);
    const tolerance = normalizedTolerance(value.tolerance);
    if (correctAnswer === null || tolerance === null) return null;
    return { ...shared, answerMode: "numeric", correctAnswer, tolerance };
  }

  if (
    (value.answerMode !== "single" && value.answerMode !== "multiple") ||
    !Array.isArray(value.optionIds) ||
    value.optionIds.length !== QUIZ_OPTION_COUNT ||
    !Array.isArray(value.correctOptionIds)
  ) {
    return null;
  }
  const optionIds = value.optionIds.map(normalizedId);
  if (optionIds.some((optionId) => optionId === null)) return null;
  const safeOptionIds = optionIds as string[];
  if (new Set(safeOptionIds).size !== safeOptionIds.length) return null;

  const correctOptionIds = value.correctOptionIds.map(normalizedId);
  if (correctOptionIds.some((optionId) => optionId === null)) return null;
  const safeCorrectOptionIds = correctOptionIds as string[];
  const maximumCorrectOptions =
    value.answerMode === "multiple" ? QUIZ_OPTION_COUNT : 1;
  if (
    safeCorrectOptionIds.length < 1 ||
    safeCorrectOptionIds.length > maximumCorrectOptions ||
    new Set(safeCorrectOptionIds).size !== safeCorrectOptionIds.length ||
    safeCorrectOptionIds.some((optionId) => !safeOptionIds.includes(optionId))
  ) {
    return null;
  }
  return {
    ...shared,
    answerMode: value.answerMode,
    correctOptionIds: safeCorrectOptionIds,
    optionIds: safeOptionIds,
  };
}

export function normalizeQuizSessionSpec(value: unknown): QuizSessionSpec | null {
  if (
    !isRecord(value) ||
    value.version !== QUIZ_SESSION_VERSION ||
    (value.kind !== "post-lecture" && value.kind !== "global-review") ||
    !Array.isArray(value.questions) ||
    value.questions.length !== QUIZ_SESSION_QUESTION_COUNT
  ) {
    return null;
  }
  const seed = normalizedSeed(value.seed);
  const targetLectureId =
    value.targetLectureId === null ? null : normalizedId(value.targetLectureId);
  if (!seed) return null;
  if (value.kind === "post-lecture" && !targetLectureId) return null;
  if (value.kind === "global-review" && targetLectureId !== null) return null;

  const questions = value.questions.map(normalizeQuestionReference);
  if (questions.some((question) => question === null)) return null;
  const safeQuestions = questions as QuizSessionQuestionReference[];
  const questionKeys = safeQuestions.map((question) =>
    questionKey(question.lectureId, question.questionId),
  );
  if (new Set(questionKeys).size !== questionKeys.length) return null;

  if (value.kind === "global-review") {
    if (safeQuestions.some((question) => question.origin !== "review")) return null;
  } else {
    const currentQuestions = safeQuestions.filter(
      (question) => question.origin === "current",
    );
    const reviewQuestions = safeQuestions.filter(
      (question) => question.origin === "review",
    );
    const validFirstLecture =
      currentQuestions.length === QUIZ_SESSION_QUESTION_COUNT &&
      reviewQuestions.length === 0;
    const validLaterLecture =
      currentQuestions.length === POST_LECTURE_CURRENT_QUESTION_COUNT &&
      reviewQuestions.length === POST_LECTURE_REVIEW_QUESTION_COUNT &&
      safeQuestions
        .slice(0, POST_LECTURE_REVIEW_QUESTION_COUNT)
        .every((question) => question.origin === "review") &&
      safeQuestions
        .slice(POST_LECTURE_REVIEW_QUESTION_COUNT)
        .every((question) => question.origin === "current");
    if (
      (!validFirstLecture && !validLaterLecture) ||
      currentQuestions.some((question) => question.lectureId !== targetLectureId) ||
      reviewQuestions.some((question) => question.lectureId === targetLectureId)
    ) {
      return null;
    }
  }

  const expectedSessionId = specIdentity(
    value.kind,
    targetLectureId,
    seed,
    safeQuestions,
  );
  if (value.sessionId !== expectedSessionId) return null;

  return {
    version: QUIZ_SESSION_VERSION,
    sessionId: expectedSessionId,
    kind: value.kind,
    seed,
    targetLectureId,
    questions: safeQuestions,
  };
}

export function serializeQuizSessionSpec(spec: QuizSessionSpec) {
  const normalized = normalizeQuizSessionSpec(spec);
  if (!normalized) throw new Error("Cannot serialize an invalid quiz session.");
  return JSON.stringify(normalized);
}

export function parseQuizSessionSpec(serialized: string | null) {
  if (!serialized) return null;
  try {
    return normalizeQuizSessionSpec(JSON.parse(serialized));
  } catch {
    return null;
  }
}

type BankEntry = {
  question: QuizSessionQuestionSource;
  bundle: QuizSessionBundleContext | null;
};

function bankEntries(bank: QuizSessionBank) {
  const entries = new Map<string, BankEntry>();
  for (const question of bank.questions) {
    entries.set(question.id, { question, bundle: null });
  }
  for (const bundle of bank.bundles ?? []) {
    bundle.parts.forEach((part, partIndex) => {
      entries.set(part.id, {
        question: part,
        bundle: {
          id: bundle.id,
          scenario: bundle.scenario,
          setup: bundle.setup,
          concept: bundle.concept,
          difficulty: bundle.difficulty,
          partIndex,
          partCount: bundle.parts.length,
        },
      });
    });
  }
  return entries;
}

/** Every part of a sampled bundle must stay contiguous and in authored order. */
function bundlesAreIntact(questions: readonly QuizSessionQuestion[]) {
  const seenBundles = new Set<string>();
  for (let index = 0; index < questions.length; index += 1) {
    const bundle = questions[index].bundle;
    if (!bundle) continue;
    if (bundle.partIndex !== 0) return false;
    const bundleKey = `${questions[index].lectureId}:${bundle.id}`;
    if (seenBundles.has(bundleKey)) return false;
    seenBundles.add(bundleKey);
    for (let part = 0; part < bundle.partCount; part += 1) {
      const candidate = questions[index + part];
      if (
        !candidate ||
        candidate.lectureId !== questions[index].lectureId ||
        candidate.bundle?.id !== bundle.id ||
        candidate.bundle.partIndex !== part ||
        candidate.origin !== questions[index].origin
      ) {
        return false;
      }
    }
    index += bundle.partCount - 1;
  }
  return true;
}

export function materializeQuizSession(
  specValue: QuizSessionSpec,
  quizzes: readonly QuizSessionBank[],
): QuizSession | null {
  requireUniqueQuestions(quizzes);
  const spec = normalizeQuizSessionSpec(specValue);
  if (!spec) return null;
  const banks = new Map(
    quizzes.map((quiz) => [quiz.lectureId, bankEntries(quiz)] as const),
  );
  const questions: QuizSessionQuestion[] = [];

  for (const reference of spec.questions) {
    const entry = banks.get(reference.lectureId)?.get(reference.questionId);
    if (!entry) return null;
    const { question, bundle } = entry;
    if (getQuizQuestionAnswerMode(question) !== reference.answerMode) return null;
    const fields: QuizSessionFields = {
      key: questionKey(reference.lectureId, reference.questionId),
      lectureId: reference.lectureId,
      origin: reference.origin,
      bundle,
    };

    if (reference.answerMode === "numeric") {
      if (!isNumericAnswerQuestion(question)) return null;
      const expected = expectedNumericAnswers(question.correctAnswer);
      const stored = expectedNumericAnswers(reference.correctAnswer);
      if (
        stored.length !== expected.length ||
        stored.some((value, index) => value !== expected[index]) ||
        reference.tolerance !== (question.tolerance ?? DEFAULT_NUMERIC_TOLERANCE)
      ) {
        return null;
      }
      questions.push({ ...(question as NumericQuestionSource), ...fields });
      continue;
    }

    if (isNumericAnswerQuestion(question)) return null;
    const authoredOptions = getQuizQuestionOptions(question);
    const options = new Map(authoredOptions.map((option) => [option.id, option]));
    const correctOptionIds = getQuizQuestionCorrectOptionIds(question);
    if (
      reference.optionIds.length !== options.size ||
      reference.optionIds.some((optionId) => !options.has(optionId)) ||
      new Set(reference.optionIds).size !== options.size ||
      reference.correctOptionIds.length !== correctOptionIds.length ||
      reference.correctOptionIds.some(
        (optionId) => !correctOptionIds.includes(optionId),
      )
    ) {
      return null;
    }
    questions.push({
      ...(question as OptionQuestionSource),
      ...fields,
      options: reference.optionIds.map((optionId) => options.get(optionId)!),
    });
  }

  if (!bundlesAreIntact(questions)) return null;

  const correctPositionCounts = [0, 0, 0, 0];
  for (const question of questions) {
    if (isNumericAnswerQuestion(question)) continue;
    const correctOptionIds = new Set(getQuizQuestionCorrectOptionIds(question));
    let foundCorrectOption = false;
    question.options.forEach((option, optionIndex) => {
      if (!correctOptionIds.has(option.id)) return;
      foundCorrectOption = true;
      correctPositionCounts[optionIndex] += 1;
    });
    // A "none of these apply" select-all legitimately has no correct option.
    if (!foundCorrectOption && correctOptionIds.size > 0) return null;
  }
  const expectedPositionCounts = targetCorrectPositionCounts(
    correctPositionCounts.reduce((total, count) => total + count, 0),
    spec.seed,
    spec.kind,
    spec.targetLectureId,
  );
  if (
    correctPositionCounts.some(
      (count, index) => count !== expectedPositionCounts[index],
    )
  ) {
    return null;
  }
  return { spec, questions };
}

function normalizeSelectedOptionIds(
  rawResponse: Record<string, unknown>,
  question: QuizSessionQuestion,
) {
  if (isNumericAnswerQuestion(question)) return null;
  const isLegacySingleResponse =
    rawResponse.optionIds === undefined && rawResponse.optionId !== undefined;
  if (isLegacySingleResponse && isMultipleAnswerQuestion(question)) return null;
  const rawOptionIds = Array.isArray(rawResponse.optionIds)
    ? rawResponse.optionIds
    : rawResponse.optionId === undefined
      ? null
      : [rawResponse.optionId];
  if (!rawOptionIds) return null;
  // An explicit empty selection is how "none of these apply" is recorded, and
  // it is a real answer rather than an absent one. Only select-all allows it.
  if (rawOptionIds.length === 0) {
    return isMultipleAnswerQuestion(question) ? [] : null;
  }

  const normalizedOptionIds = rawOptionIds.map(normalizedId);
  if (normalizedOptionIds.some((optionId) => optionId === null)) return null;
  const uniqueOptionIds = new Set(normalizedOptionIds as string[]);
  if (uniqueOptionIds.size !== normalizedOptionIds.length) return null;

  const selectedOptionIds = getQuizQuestionOptions(question)
    .filter((option) => uniqueOptionIds.has(option.id))
    .map((option) => option.id);
  if (
    selectedOptionIds.length !== uniqueOptionIds.size ||
    (!isMultipleAnswerQuestion(question) && selectedOptionIds.length !== 1)
  ) {
    return null;
  }
  return selectedOptionIds;
}

/**
 * Keeps the raw typed string rather than a parsed number so an unparseable
 * entry is graded incorrect instead of silently reverting to unanswered.
 */
function normalizeNumericValue(rawValue: unknown, question: QuizSessionQuestion) {
  if (!isNumericAnswerQuestion(question) || typeof rawValue !== "string") {
    return null;
  }
  const value = rawValue.trim();
  return value && value.length <= MAX_NUMERIC_RESPONSE_LENGTH ? value : null;
}

export function normalizeQuizSessionResponses(
  value: unknown,
  session: QuizSession,
): QuizSessionResponseMap {
  if (!isRecord(value)) return {};
  const questions = new Map(
    session.questions.map((question) => [question.key, question]),
  );
  const responses: QuizSessionResponseMap = {};

  for (const [rawKey, rawResponse] of Object.entries(value)) {
    const key = normalizedId(rawKey);
    const question = key ? questions.get(key) : undefined;
    if (!key || !question || !isRecord(rawResponse)) continue;

    if (rawResponse.kind === "skipped") {
      const previousNumericValue = normalizeNumericValue(
        rawResponse.previousNumericValue,
        question,
      );
      if (previousNumericValue) {
        responses[key] = { kind: "skipped", previousNumericValue };
        continue;
      }
      const previousOptionIds = normalizeSelectedOptionIds(
        { optionIds: rawResponse.previousOptionIds },
        question,
      );
      responses[key] = previousOptionIds
        ? { kind: "skipped", previousOptionIds }
        : { kind: "skipped" };
      continue;
    }

    if (rawResponse.kind !== "answer") continue;
    if (isNumericAnswerQuestion(question)) {
      const numericValue = normalizeNumericValue(rawResponse.numericValue, question);
      if (numericValue) responses[key] = { kind: "answer", numericValue };
      continue;
    }
    const optionIds = normalizeSelectedOptionIds(rawResponse, question);
    if (optionIds) responses[key] = { kind: "answer", optionIds };
  }
  return responses;
}

export function answerQuizSessionQuestion(
  responses: Readonly<QuizSessionResponseMap>,
  session: QuizSession,
  key: string,
  optionIdsValue: string | readonly string[],
): QuizSessionResponseMap {
  const normalized = normalizeQuizSessionResponses(responses, session);
  const question = session.questions.find((candidate) => candidate.key === key);
  if (!question) return normalized;
  const optionIds = normalizeSelectedOptionIds(
    {
      kind: "answer",
      optionIds: Array.isArray(optionIdsValue) ? optionIdsValue : [optionIdsValue],
    },
    question,
  );
  if (!optionIds) return normalized;
  return { ...normalized, [key]: { kind: "answer", optionIds } };
}

export function answerQuizSessionNumericQuestion(
  responses: Readonly<QuizSessionResponseMap>,
  session: QuizSession,
  key: string,
  numericValue: string,
): QuizSessionResponseMap {
  const normalized = normalizeQuizSessionResponses(responses, session);
  const question = session.questions.find((candidate) => candidate.key === key);
  if (!question) return normalized;
  const value = normalizeNumericValue(numericValue, question);
  if (value) {
    return { ...normalized, [key]: { kind: "answer", numericValue: value } };
  }
  const cleared = { ...normalized };
  delete cleared[key];
  return cleared;
}

export function skipQuizSessionQuestion(
  responses: Readonly<QuizSessionResponseMap>,
  session: QuizSession,
  key: string,
): QuizSessionResponseMap {
  const normalized = normalizeQuizSessionResponses(responses, session);
  if (!session.questions.some((question) => question.key === key)) return normalized;
  const current = normalized[key];
  if (current?.kind === "answer") {
    return {
      ...normalized,
      [key]:
        current.numericValue === undefined
          ? { kind: "skipped", previousOptionIds: current.optionIds }
          : { kind: "skipped", previousNumericValue: current.numericValue },
    };
  }
  return { ...normalized, [key]: { kind: "skipped" } };
}

function optionIdSetsMatch(
  selectedOptionIds: readonly string[],
  correctOptionIds: readonly string[],
) {
  if (selectedOptionIds.length !== correctOptionIds.length) return false;
  const selected = new Set(selectedOptionIds);
  return correctOptionIds.every((optionId) => selected.has(optionId));
}

export function isQuizSessionAnswerCorrect(
  question: QuizSessionQuestion,
  response: QuizSessionResponse,
) {
  if (response.kind !== "answer") return false;
  if (isNumericAnswerQuestion(question)) {
    return (
      response.numericValue !== undefined &&
      isNumericQuizAnswerCorrect(question, response.numericValue)
    );
  }
  return (
    response.optionIds !== undefined &&
    optionIdSetsMatch(response.optionIds, getQuizQuestionCorrectOptionIds(question))
  );
}

export function evaluateQuizSession(
  session: QuizSession,
  responsesValue: Readonly<QuizSessionResponseMap>,
): QuizSessionEvaluation {
  const responses = normalizeQuizSessionResponses(responsesValue, session);
  const missingQuestionKeys: string[] = [];
  const correctness: Record<string, boolean | null> = {};
  let score = 0;
  let answered = 0;
  let skipped = 0;

  for (const question of session.questions) {
    const response = responses[question.key];
    if (!response) {
      missingQuestionKeys.push(question.key);
      correctness[question.key] = null;
    } else if (response.kind === "skipped") {
      skipped += 1;
      correctness[question.key] = null;
    } else {
      answered += 1;
      const correct = isQuizSessionAnswerCorrect(question, response);
      correctness[question.key] = correct;
      if (correct) score += 1;
    }
  }

  return {
    score,
    total: session.questions.length,
    answered,
    skipped,
    responded: answered + skipped,
    complete: missingQuestionKeys.length === 0,
    missingQuestionKeys,
    correctness,
  };
}
