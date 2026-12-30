import { readFileSync } from "node:fs";
import { join } from "node:path";
import { notFound } from "next/navigation";
import { chapters } from "@/lib/content";
import {
  materializeQuizSession,
  type QuizSessionBank,
  type QuizSessionSpec,
} from "@/lib/quiz-session";
import type { Chapter } from "@/lib/types";
import Quiz from "@/components/Quiz";

/** A missing or malformed bank drops out, and the quiz explains the gap. */
function loadBanks(list: Chapter[]): QuizSessionBank[] {
  return list.flatMap((c) => {
    try {
      const bank: QuizSessionBank = JSON.parse(
        readFileSync(join(process.cwd(), "content", c.nn, "quiz.json"), "utf8"),
      );
      if (bank.lectureId !== c.id) throw Error("Expected lectureId " + c.id);
      // The engine validates every bank before it looks at the session.
      materializeQuizSession({} as QuizSessionSpec, [bank]);
      return [bank];
    } catch (error) {
      console.warn(
        "Skipping quiz bank " + c.nn + ": " + (error instanceof Error ? error.message : error),
      );
      return [];
    }
  });
}

export const dynamicParams = false;
export function generateStaticParams() {
  return chapters.map(({ nn }) => ({ nn }));
}
type Props = { params: Promise<{ nn: string }> };
export async function generateMetadata({ params }: Props) {
  const { nn } = await params;
  return { title: "Quiz: " + chapters.find((c) => c.nn === nn)?.topic };
}
export default async function QuizPage({ params }: Props) {
  const { nn } = await params;
  const chapter = chapters.find((c) => c.nn === nn);
  if (!chapter) notFound();
  // Later chapters can never appear here, so their answers stay off the page.
  return <Quiz key={nn} chapter={chapter} banks={loadBanks(chapters.slice(0, chapter.number))} />;
}
