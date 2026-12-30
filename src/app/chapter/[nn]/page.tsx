import { notFound } from "next/navigation";
import { chapters, readLesson } from "@/lib/content";
import Reader from "@/components/Reader";

export const dynamicParams = false;
export function generateStaticParams() {
  return chapters.map(({ nn }) => ({ nn }));
}
type Props = { params: Promise<{ nn: string }> };
export async function generateMetadata({ params }: Props) {
  const { nn } = await params;
  return { title: chapters.find((c) => c.nn === nn)?.topic };
}
export default async function ChapterPage({ params }: Props) {
  const { nn } = await params;
  const chapter = chapters.find((c) => c.nn === nn);
  if (!chapter) notFound();
  return <Reader key={nn} chapter={chapter} lesson={readLesson(chapter)} />;
}
