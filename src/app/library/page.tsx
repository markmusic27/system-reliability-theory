import type { Metadata } from "next";

import Library from "@/components/Library";
import type { LibraryGroup, LibrarySection, LibraryTerm } from "@/components/Library";
import { chapters, readLesson } from "@/lib/content";
import type { Section } from "@/lib/types";

import glossary from "../../../content/glossary.json";

export const metadata: Metadata = {
  title: "Course content",
  description: "Chapters, saved notes, glossary, source and backup.",
};

type GlossaryEntry = {
  term: string;
  /** Acronym or symbol. Empty when the term has none. */
  short: string;
  definition: string;
  chapter: number;
  /** Section of the source book, such as "5.4". */
  section?: string;
};

/** A chapter that is missing or half written simply has no sections yet. */
function readSections(chapter: (typeof chapters)[number]): Section[] {
  try {
    const { sections } = readLesson(chapter);
    return Array.isArray(sections) ? sections : [];
  } catch {
    return [];
  }
}

function bookSection(ref: string) {
  return ref.replace(/^§\s*/, "").split(".").slice(0, 2).join(".");
}

function mentions(section: Section, entry: GlossaryEntry) {
  // Emphasis can fall inside a term, as in "minimal **cut set**".
  const text = `${section.title} ${section.body} ${section.math ?? ""}`
    .replace(/\*+|(?<!\w)_+|_+(?!\w)/g, "");
  const names = [entry.term.replace(/\s*\(.*\)$/, "").toLowerCase()];
  const acronym = /^[A-Z][A-Za-z]+$/.test(entry.short)
    ? new RegExp(`\\b${entry.short}\\b`)
    : null;
  return names.some((name) => text.toLowerCase().includes(name)) || !!acronym?.test(text);
}

/** Prefer a lesson section that covers the source section and uses the term. */
function findSection(sections: Section[], entry: GlossaryEntry) {
  const covering = entry.section
    ? sections.filter((section) =>
        section.refs?.some((ref) => bookSection(ref) === bookSection(entry.section!)),
      )
    : [];
  return (
    covering.find((section) => mentions(section, entry)) ??
    sections.find((section) => mentions(section, entry)) ??
    covering[0]
  );
}

export default function LibraryPage() {
  const lessons = new Map(chapters.map((chapter) => [chapter.id, readSections(chapter)]));

  const sections: Record<string, LibrarySection[]> = {};
  for (const [id, list] of lessons) {
    sections[id] = list.map((section) => ({
      id: section.id,
      title: section.title,
      refs: section.refs ?? [],
    }));
  }

  const groups: LibraryGroup[] = [];
  for (const { id, group } of chapters) {
    const current = groups.at(-1);
    if (current?.name === group) current.chapters.push(id);
    else groups.push({ name: group, chapters: [id] });
  }

  const terms: LibraryTerm[] = (glossary as GlossaryEntry[]).flatMap((entry) => {
    const chapter = chapters.find((item) => item.number === entry.chapter);
    if (!chapter) return [];
    const section = findSection(lessons.get(chapter.id) ?? [], entry);
    return {
      term: entry.term,
      short: entry.short,
      definition: entry.definition,
      nn: chapter.nn,
      href: `/chapter/${chapter.nn}${section ? `#${section.id}` : ""}`,
    };
  });

  return <Library groups={groups} sections={sections} terms={terms} />;
}
