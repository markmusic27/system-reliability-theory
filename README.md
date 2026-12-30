# System Reliability Theory

A private, self-study course on the reliability of robot fleets. It has 16 chapters, each with a lesson, exercises to work by hand, an interactive lab and a quiz. The study calendar runs from December 27, 2026 to January 6, 2027.

A deployment is closed to everyone but the Google accounts listed in `ALLOWED_EMAILS`. There is no server database: reading position, notes, lab settings and quiz attempts are saved only in the browser that made them.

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
| `npm run format` | Formats the code with Prettier. `npm run format:check` only reports. |

To check one chapter, run `npm run verify:content -- --chapter 05`. Add `--strict` to treat warnings as failures.

## Sign-in

`src/proxy.ts` turns every request away to `/login` unless it carries a Supabase session from a Google sign-in whose email is in `ALLOWED_EMAILS`. Only the login page, its photograph, style sheets, fonts and the icon are open. Local development (`npm run dev`) checks too, so it needs the same variables in `.env.local`, with `SITE_URL=http://127.0.0.1:3247`; `SKIP_SIGN_IN=1` opens it up and does nothing in a production build.

A deployment needs four variables, listed in `.env.example`: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `ALLOWED_EMAILS` and `SITE_URL`. In the Supabase project, Google must be enabled as a provider and `<SITE_URL>/auth/callback` added to the allowed redirect URLs.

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

1. For a new chapter, add its entry to `src/data/catalog.json` and its lab to `src/labs/index.tsx`. The calendar tests expect 16 chapters over 11 dates, so update them too.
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

The home page opens on a dark cover with one photograph, an [orbital sunrise](https://images.nasa.gov/details/iss073e1068530) taken from the International Space Station (NASA), stored in `public/photographs/`. The title is blended against it, so the letters invert where the light crosses them. The page takes the chosen theme below the cover. Each lesson opens on a shorter cover with a photograph of its own, listed in `src/lib/covers.ts` and credited under the lesson’s sources. A cover’s lower corners are square at the top of the page and round slightly as it scrolls. The quotation at the foot comes from [Richard Feynman’s appendix to the Rogers Commission report](https://www.nasa.gov/history/rogersrep/v2appf.htm).

| Chapter | Photograph | Credit |
| --- | --- | --- |
| 01 | [Aurora over the southern Indian Ocean](https://images.nasa.gov/details/iss040e117958) | NASA |
| 02 | [A Hitachi HD61700 microprocessor, top metal layer](https://commons.wikimedia.org/wiki/File:Hitachi_HD61700_microprocessor_top_metal_die_shot.jpg) | Piotr433, CC0 |
| 03 | [A B-2 Spirit under a tanker’s boom](https://commons.wikimedia.org/wiki/File:2nd_Air_Refueling_Squadron_refuels_B-2%27s_161110-F-GV347-141.jpg) | U.S. Air Force, Senior Airman Keith James |
| 04 | [Inside the WEST tokamak](https://commons.wikimedia.org/wiki/File:Int%C3%A9rieur_Tokamak_WEST.jpg) | Christophe Roux, IRFM, CC BY 4.0 |
| 05 | [Mitochondria in cone photoreceptors](https://commons.wikimedia.org/wiki/File:Cone_mitochrondia.png) | NIH Image Gallery |
| 06 | [A Dragon cargo ship berthed to the station](https://images.nasa.gov/details/iss043e125565) | NASA |
| 07 | [Station solar arrays over the limb](https://images.nasa.gov/details/iss056e097867) | NASA |
| 08 | [A fruit fly retina under the microscope](https://commons.wikimedia.org/wiki/File:Degenerating-drosophila-retina.jpg) | Guillaume Thuery, CC BY-SA 4.0 |
| 09 | [Dextre and Canadarm2 over city lights](https://images.nasa.gov/details/iss030e048067) | NASA |
| 10 | [A deuterium plasma in the TFTR tokamak](https://commons.wikimedia.org/wiki/File:U.S._Department_of_Energy_-_Science_-_114_036_002_(14281232250).jpg) | U.S. Department of Energy |
| 11 | [Orion with the Moon and a crescent Earth](https://images.nasa.gov/details/art002e009567) | NASA |
| 12 | [An SR-71 Blackbird over snow-covered mountains](https://commons.wikimedia.org/wiki/File:Lockheed_SR-71_Blackbird.jpg) | U.S. Air Force, Judson Brohmer |
| 13 | [A shuttle launch at night](https://images.nasa.gov/details/KSC-00pp1806) | NASA |
| 14 | [Microplastics inside a cell](https://commons.wikimedia.org/wiki/File:Microplastics_that_have_penetrated_inside_cells.png) | Denis Karimov and Iana Valova, CC BY 4.0 |
| 15 | [The Moon above the atmosphere](https://images.nasa.gov/details/iss055e000034) | NASA |
| 16 | [Aurora and city lights over the Midwest](https://images.nasa.gov/details/iss029e012564) | NASA |

The login page uses [Earth setting behind the Moon](https://images.nasa.gov/details/art002e009288), seen from Orion (NASA).

The mark is $R(t)$, the survivor function, drawn from KaTeX’s glyph outlines in `src/components/Mark.tsx` and `src/app/icon.svg`. Every page shares one bar: course links on the left, the mark in the middle, which gives way to the course name on scroll, and the theme switch on the right. On the home page it floats over the cover and hides while scrolling down.

## Privacy

The textbook PDF, planning files and private names stay out of the repository. `.gitignore` excludes the PDF and planning files, and the verifier scans `content/` and `src/` for known private strings. The cases, people and measurements in the exercises are fictional.
