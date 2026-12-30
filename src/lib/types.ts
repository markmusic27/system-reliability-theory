import type { QuizSessionSpec, QuizSessionResponseMap } from "./quiz-session";

/** An exercise to work on paper, with its solution hidden until asked for. */
export interface Practice {
  id: string;
  prompt: string;
  solution: string;
  /** Extra work outside the lesson's planned time. */
  optional?: boolean;
}

export interface Section {
  id: string;
  title: string;
  body: string;
  refs: string[];
  math?: string;
  practice?: Practice[];
}

export interface Lesson {
  hook: string;
  prediction: string;
  sections: Section[];
  labAfter: string;
  /** Section after which the reader suggests a break. */
  pauseAfter?: string;
  debrief: string;
  decision: string;
  modelAnswer: string;
}

export type LabState = Record<string, number | string | boolean>;
export type LabProps = { value: LabState; onChange: (patch: LabState) => void };
export interface Chapter {
  id: string;
  number: number;
  nn: string;
  date: string;
  title: string;
  topic: string;
  group: string;
  minutes: number;
  lab: string;
  sourceTitle: string;
  range: number[];
  sections: Record<string, { title: string; page: number } | undefined>;
}

export type ChapterRecord = {
  block?: string;
  note?: string;
  prediction?: string;
  decision?: string;
  lab?: LabState;
  done?: boolean;
  opened?: boolean;
  modelVisible?: boolean;
};
export interface Attempt {
  spec: QuizSessionSpec;
  responses: QuizSessionResponseMap;
  submitted?: { at: number; score: number; missed: string[] };
}
export type StudyData = {
  version: 1;
  records: Record<string, ChapterRecord>;
  attempts: Record<string, Attempt[]>;
  last?: string;
};
