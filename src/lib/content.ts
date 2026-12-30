import { readFileSync } from "node:fs";
import { join } from "node:path";
import catalog from "@/data/catalog.json";
import type { Chapter, Lesson } from "./types";
import type { QuizSessionBank } from "./quiz-session";

export const chapters: Chapter[] = catalog;

// The path component always comes from our catalog.
export function readLesson(chapter: Chapter): Lesson {
  return JSON.parse(
    readFileSync(join(process.cwd(), "content", chapter.nn, "lesson.json"), "utf8"),
  );
}
export function readBanks(through = chapters.length): QuizSessionBank[] {
  return chapters
    .slice(0, through)
    .map((c) =>
      JSON.parse(readFileSync(join(process.cwd(), "content", c.nn, "quiz.json"), "utf8")),
    );
}
