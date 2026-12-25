export type LectureQuizDifficulty = "foundation" | "exam" | "challenge";

export type LectureQuizAnswerMode = "single" | "multiple" | "numeric";

export type LectureQuizOption = {
  id: string;
  text: string;
};

type LectureQuizQuestionBase = {
  id: string;
  concept: string;
  difficulty: LectureQuizDifficulty;
  prompt: string;
  explanation: string;
  /** Book section reference and link to a stable lesson anchor. */
  sourceRefs: readonly string[];
};

export type LectureQuizQuestion = LectureQuizQuestionBase &
  (
    | {
        answerMode?: "single";
        options: readonly LectureQuizOption[];
        correctOptionId: string;
        correctOptionIds?: never;
        correctAnswer?: never;
        tolerance?: never;
        answerLabel?: never;
        placeholder?: never;
      }
    | {
        answerMode: "multiple";
        options: readonly LectureQuizOption[];
        correctOptionIds: readonly string[];
        correctOptionId?: never;
        correctAnswer?: never;
        tolerance?: never;
        answerLabel?: never;
        placeholder?: never;
      }
    | {
        // The input's placeholder is derived from the answer's arity, never
        // authored: hand-written placeholders kept spelling out the answer.
        answerMode: "numeric";
        correctAnswer: number | readonly number[];
        tolerance?: number;
        answerLabel?: string;
        options?: never;
        correctOptionId?: never;
        correctOptionIds?: never;
      }
  );

/**
 * An exam-style problem: one scenario stem followed by parts that are answered
 * and scored independently. The session sampler keeps parts adjacent and in
 * authored order so the stem stays above the part it sets up.
 */
export type LectureQuizBundle = {
  id: string;
  concept: string;
  difficulty: LectureQuizDifficulty;
  /** Short scenario name shown on the bundle header, e.g. "F1 racing line". */
  scenario: string;
  setup: string;
  sourceRefs: readonly string[];
  parts: readonly LectureQuizQuestion[];
};

export type LectureQuiz = {
  lectureId: string;
  questions: readonly LectureQuizQuestion[];
  bundles?: readonly LectureQuizBundle[];
};

/** The pseudo-lecture that owns questions spanning several lectures. */
export const SYNTHESIS_BANK_ID = "synthesis" as const;

type SynthesisRequirement = {
  /** Every listed lecture must already be covered for the item to be eligible. */
  requiresLectureIds: readonly string[];
};

export type SynthesisQuizQuestion = LectureQuizQuestion & SynthesisRequirement;
export type SynthesisQuizBundle = LectureQuizBundle & SynthesisRequirement;

export type SynthesisQuiz = {
  lectureId: typeof SYNTHESIS_BANK_ID;
  questions: readonly SynthesisQuizQuestion[];
  bundles?: readonly SynthesisQuizBundle[];
};

export const BUNDLE_PART_LABELS = ["a", "b", "c", "d"] as const;

export const MIN_BUNDLE_PARTS = 2;
export const MAX_BUNDLE_PARTS = BUNDLE_PART_LABELS.length;
export const QUIZ_OPTION_COUNT = 4;

export function quizOptions(
  a: string,
  b: string,
  c: string,
  d: string,
): readonly LectureQuizOption[] {
  return [
    { id: "a", text: a },
    { id: "b", text: b },
    { id: "c", text: c },
    { id: "d", text: d },
  ];
}

export function defineLectureQuiz<const T extends LectureQuiz>(quiz: T): T {
  return quiz;
}

export function defineSynthesisQuiz<const T extends SynthesisQuiz>(quiz: T): T {
  return quiz;
}

export function lectureQuizItemCount(quiz: LectureQuiz): number {
  return (
    quiz.questions.length +
    (quiz.bundles ?? []).reduce((total, bundle) => total + bundle.parts.length, 0)
  );
}
