# System Reliability Theory

A private, self-study course on the reliability of robot fleets. It has 16 chapters, each with a lesson, exercises to work by hand, an interactive lab and a quiz. The study calendar runs from December 27, 2026 to January 5, 2027.

There is no account or server database. Reading position, notes, lab settings and quiz attempts are saved only in the browser that made them.

## Run it

Needs Node 22.18 or later.

```sh
npm install
npm run dev
```

The dev server listens on [127.0.0.1:3247](http://127.0.0.1:3247).

| Command | What it does |
| --- | --- |
| `npm run build` | Production build. `npm start` serves it on the same port. |
| `npm test` | Calendar, quiz engine and content tests. Fails while any chapter is missing or broken. |
| `npm run verify:content` | One line per chapter, then each problem. Exits non-zero on a failure. |
| `npm run lint`, `npm run typecheck` | ESLint and TypeScript. |

To check one chapter, run `npm run verify:content -- --chapter 05`. Add `--strict` to treat warnings as failures.

## Layout

| Path | Contents |
| --- | --- |
| `content/NN/lesson.json` | Lesson text for chapter NN, in Markdown with KaTeX math |
| `content/NN/quiz.json` | Quiz bank for chapter NN |
| `src/labs/NN.tsx` | Interactive lab for chapter NN, registered in `src/labs/index.tsx` |
| `src/data/catalog.json` | Chapter titles, dates, book section numbers and minutes (lesson plus a 30 minute quiz) |
| `src/data/quiz-schema.ts` | Quiz bank types |
| `src/lib/` | Lesson types, content loading, calendar, saved progress and the seeded quiz engine |
| `src/app/`, `src/components/` | Pages and shared interface |
| `scripts/`, `test/` | Content verifier and tests |

## Add or edit a chapter

1. For a new chapter, add its entry to `src/data/catalog.json` and its lab to `src/labs/index.tsx`. The calendar tests expect 16 chapters over 10 dates, so update them too.
2. Write `content/NN/lesson.json` with a hook, a prediction, 4–10 sections, a debrief, a decision and a model answer. Each section has a stable kebab-case `id` and the book sections it draws on. `labAfter` names the section the lab follows. Section bodies should total 1,400–4,800 words.
   - A section may have `practice`, a list of exercises such as `{"id": "find-mttf", "prompt": "...", "solution": "..."}`. Each appears after the section as "Work it yourself", with the solution hidden behind a toggle. IDs are kebab-case and unique within the lesson. An exercise links as `#section-id-practice-id`. Add `"optional": true` for extra work outside the lesson's planned time. It shows as "Optional practice", and at least one exercise must stay required.
   - `pauseAfter` is optional. It names the section after which the reader marks a good place to stop. If the lab follows that section, the marker comes after the lab.
3. Write `content/NN/quiz.json` with at least 6 single-answer, 3 multiple-answer and 6 numeric standalone questions, and at least 3 bundles of exactly 2 parts. IDs start with `cNN-`. Each `sourceRefs` is `["SRT3 §x.y", "/chapter/NN#section-id"]`, where SRT3 is *System Reliability Theory*, third edition. Options are shuffled for each attempt, so never refer to one by letter or place ("option B", "the last two options", "all of the above").
4. Write `src/labs/NN.tsx` as a client component with a default export that takes `value` and `onChange` (`LabProps` in `src/lib/types.ts`).
5. Run `npm run verify:content -- --chapter NN`, then `npm test`.

Use `$...$` for inline math and, in lessons only, `$$...$$` for display math. Write a literal dollar sign as `\$`. Raw HTML is not rendered.

Keep existing section and question IDs when editing. Quiz links and saved attempts refer to them.

## Quiz sessions

Each attempt draws 14 questions from the bank, planned at 30 minutes. A chapter quiz asks 4 review questions from finished chapters, then 10 from its own chapter, or 14 from its own chapter when there is nothing to review. About 40% are numeric and 20% select-all. These numbers are constants at the top of `src/lib/quiz-session.ts`. Changing the session length replaces unfinished drafts and keeps checked scores.

## Cover

The cover cycles through seven locally stored photographs, one every eight seconds. Reduced motion keeps the sunrise still. The quotation comes from [Richard Feynman’s appendix to the Rogers Commission report](https://www.nasa.gov/history/rogersrep/v2appf.htm).

| Photograph | Credit |
| --- | --- |
| [Orbital sunrise](https://images.nasa.gov/details/iss073e1068530) | NASA |
| [B-2 Spirit](https://commons.wikimedia.org/wiki/File:B2PlanView.jpg) | U.S. Air Force, Staff Sgt. Bennie J. Davis III |
| [Falcon 9, Crew-13](https://images.nasa.gov/details/KSC-20261001-PH-KLS01_0009) | NASA, Kim Shiflett |
| [Canadarm2 and Cygnus](https://images.nasa.gov/details/iss071e418233) | NASA |
| [Robonaut 2](https://images.nasa.gov/details/NHQ202410240004) | NASA, Keegan Barber |
| [Curiosity at Buckskin](https://images.nasa.gov/details/PIA19808) | NASA/JPL-Caltech/MSSS |
| [Hubble before deployment](https://images.nasa.gov/details/s31-10-018) | NASA |

## Privacy

The textbook PDF, planning files and private names stay out of the repository. `.gitignore` excludes the PDF and planning files, and the verifier scans `content/` and `src/` for known private strings. The cases, people and measurements in the exercises are fictional.
