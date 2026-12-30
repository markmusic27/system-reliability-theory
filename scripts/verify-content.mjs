// Content gate for the authored lessons, quiz banks and labs. Prints one line
// per chapter, then every problem found, and exits non-zero on any failure.
//
//   node scripts/verify-content.mjs [--chapter NN] [--strict]
//
// The checks are pure functions of parsed JSON so test/content.test.mjs can
// reuse them. They must survive missing or half-written content.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import katex from "katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkParse from "remark-parse";
import ts from "typescript";
import { unified } from "unified";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));

const MIN_WORDS = 1400;
const MAX_WORDS = 4800;
const MIN_EXPLANATION = 80;
const LONGEST_SHARE = 0.6;
// Minimums, 15 standalone questions in all.
const STANDALONE_MODES = { single: 6, multiple: 3, numeric: 6 };
const MIN_BUNDLES = 3;
const BUNDLE_PARTS = 2;
const OPTION_IDS = ["a", "b", "c", "d"];
const DIFFICULTIES = ["foundation", "exam", "challenge"];
const LESSON_TEXT = ["hook", "prediction", "debrief", "decision", "modelAnswer"];
const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Names that must never ship, one word or two, stored as SHA-256 so this file does not itself
// put them in the repository. A hit prints the name it found in the content.
// To add one: printf %s 'First Last' | shasum -a 256
const PRIVATE_WORDS = new Set([
  "133525e4312b5d4212b9ed28340ae7622f71d673daec92db0c9db92070eaa533",
  "6bffff4addea76a9d0644f897323081d14e8f83022ecb6b0b6ff76c5393957ba",
  "7e3c0f4f7fa45f34a5197873e54774e6497bf9b6f1eb93e6fe971e59a452e2de",
  "8647908b6579b5d5e0cb987a621f464b8a81a3737b7d20d4a22a1a8a9f82b8ca",
  "bf90d29a5ccb2df544441fe986ac53325b6cb8de08a88ad83790bdb41f8c28c3",
  "db7ee413d60408e5d9107eb127a850e8e403feb1e1c0d07142b6226556543183",
  "e0ebe4ec4c61126e9b1e4c1686ce37203eea1442f250ea45df82ab3acac96462",
]);
const PRIVATE_PATH = "/Users/";
const TEXT_FILES = new Set([
  ".json",
  ".md",
  ".mdx",
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  ".css",
  ".svg",
  ".html",
  ".txt",
]);

// Options are shuffled for every attempt, so text may not point at one by its
// letter or place. Letters are upper case or in brackets, since "choice a" and
// "answer a question" are ordinary prose, and places need "the", since "a third
// option" and "their first choice" are too.
const OPTION = "(?:option|choice|answer|alternative|distractor)s?";
const PLACE = "(?:first|second|third|fourth|last|final|top|bottom)";
const OPTION_POINTERS = [
  new RegExp(String.raw`\b${OPTION}\s+(?:\([A-Da-d]\)|[A-D]\b)`, "gi"),
  /\b(?:option|choice)s?\s+(?:[1-4]\b(?![.,]\d|\s*%)|(?:one|two|three|four)\b)/gi,
  new RegExp(
    String.raw`\bthe\s+${PLACE}(?:(?:\s*,\s*|\s+and\s+|\s*,\s*and\s+|\s+or\s+)${PLACE})*(?:\s+(?:two|three))?(?:\s+listed)?\s+${OPTION}\b`,
    "gi",
  ),
  /\b(?:all|none|any|both|neither|either)\s+of\s+the\s+above\b/gi,
];

/** Phrases in quiz text that stop making sense once the options are shuffled. */
export function findOptionPointers(text) {
  const plain = text
    .replace(/\$([A-D])\$/g, "$1")
    .replace(/(?<!\\)\$[^$]*\$/g, "$")
    .replace(/[*_`]/g, "");
  return OPTION_POINTERS.flatMap((pattern) => plain.match(pattern) ?? []).filter(
    // The first pattern ignores case for its noun, so drop bare lower-case letters here.
    (phrase) => !/\s[a-d]$/.test(phrase),
  );
}

const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isText = (value) => typeof value === "string" && value.trim() !== "";
const list = (value) => (Array.isArray(value) ? value : []);
const words = (text) => text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
const excerpt = (text) => JSON.stringify(text.length > 60 ? `${text.slice(0, 57)}...` : text);

export function catalogChapters(root = ROOT) {
  return JSON.parse(readFileSync(join(root, "src/data/catalog.json"), "utf8"));
}

/** Collects failures and warnings for one chapter. */
export function createReport() {
  const failures = [];
  const warnings = [];
  return {
    failures,
    warnings,
    fail: (message) => failures.push(message),
    warn: (message) => warnings.push(message),
  };
}

function readJson(file, label, report) {
  if (!existsSync(file)) {
    report.fail(`${label} is missing`);
    return null;
  }
  try {
    const value = JSON.parse(readFileSync(file, "utf8"));
    if (isObject(value)) return value;
    report.fail(`${label} must be a JSON object`);
  } catch (error) {
    report.fail(`${label} does not parse: ${error.message}`);
  }
  return null;
}

// Node cannot import a .tsx file, so take displayMath out of the component's
// source. That runs the site's own normalization instead of a copy of it.
async function loadDisplayMath() {
  const file = join(ROOT, "src/components/Markdown.tsx");
  const code = /^export function displayMath\b[\s\S]*?^}/m.exec(readFileSync(file, "utf8"))?.[0];
  if (!code) throw new Error("src/components/Markdown.tsx no longer exports function displayMath");
  const { outputText } = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return (await import(`data:text/javascript,${encodeURIComponent(outputText)}`)).displayMath;
}
const displayMath = await loadDisplayMath();

// The same parser and plugins as src/components/Markdown.tsx, so a span counts
// as math here exactly when the page would render it as math.
const parser = unified().use(remarkParse).use(remarkGfm).use(remarkMath);

/**
 * Checks delimiters, KaTeX and raw HTML in one Markdown string. `inline` matches
 * the component's inline prop, which skips the display math normalization.
 */
export function checkMarkdown(text, where, report, { prose = false, inline = false } = {}) {
  if (typeof text !== "string") return;
  const source = inline ? text : displayMath(text);
  const semicolons = [];

  const visit = (node) => {
    const raw = source.slice(node.position?.start.offset, node.position?.end.offset);
    if (node.type === "math" || node.type === "inlineMath") {
      if (node.type === "math" && (node.meta || !/\n\s*\$\$+\s*$/.test(raw))) {
        report.fail(`${where}: unbalanced $$ near ${excerpt(raw)}`);
        return;
      }
      // Two prices in one sentence pair up as math. Escape them as \$.
      if (node.type === "inlineMath" && /^\d[\d,.]*\s+[a-z]{2,}\s/i.test(node.value)) {
        report.fail(`${where}: prose read as math, escape the dollar sign in ${excerpt(raw)}`);
      }
      try {
        katex.renderToString(node.value, {
          displayMode: node.type === "math",
          throwOnError: true,
          strict: false,
          trust: false,
        });
      } catch (error) {
        report.fail(`${where}: KaTeX error in ${excerpt(raw)}: ${error.message}`);
      }
    } else if (node.type === "html") {
      report.fail(`${where}: raw HTML ${excerpt(raw)}`);
    } else if (node.type === "text") {
      if (/(?<!\\)\$/.test(raw)) {
        report.fail(
          `${where}: unbalanced $ near ${excerpt(raw.slice(Math.max(0, raw.search(/(?<!\\)\$/) - 20)))}`,
        );
      }
      const at = node.value.indexOf(";");
      if (prose && at >= 0) semicolons.push(node.value.slice(Math.max(0, at - 25), at + 25));
    }
    for (const child of node.children ?? []) visit(child);
  };

  visit(parser.parse(source));
  for (const text of semicolons) report.warn(`${where}: semicolon in prose near ${excerpt(text)}`);
}

/** Returns the usable section ids, the body word count and the exercise counts. */
export function checkLesson(lesson, chapter, report) {
  for (const field of LESSON_TEXT) {
    if (isText(lesson[field])) {
      checkMarkdown(lesson[field], field, report, { prose: true });
    } else {
      report.fail(`lesson ${field} is missing or empty`);
    }
  }

  const sections = list(lesson.sections);
  if (sections.length < 4 || sections.length > 10) {
    report.fail(`lesson has ${sections.length} sections, needs 4 to 10`);
  }

  const ids = new Set();
  const practiceIds = new Set();
  const anchors = [];
  let exercises = 0;
  let optional = 0;
  let count = 0;

  function checkPractice(section, where) {
    if (section.practice === undefined) return;
    if (!Array.isArray(section.practice)) {
      report.fail(`${where}: practice must be an array`);
      return;
    }
    section.practice.forEach((item, index) => {
      exercises += 1;
      if (!isObject(item)) {
        report.fail(`${where}: practice ${index + 1} is not an object`);
        return;
      }
      const itemWhere = `${where} practice ${isText(item.id) ? item.id : index + 1}`;
      if (!isText(item.id) || !KEBAB.test(item.id)) {
        report.fail(`${itemWhere}: id must be kebab-case`);
      } else if (practiceIds.has(item.id)) {
        report.fail(`${itemWhere}: duplicate practice id`);
      } else {
        practiceIds.add(item.id);
        anchors.push({ where: itemWhere, id: `${section.id}-${item.id}` });
      }
      if (item.optional === true) optional += 1;
      else if (item.optional !== undefined && item.optional !== false) {
        report.fail(`${itemWhere}: optional must be true or false`);
      }
      for (const field of ["prompt", "solution"]) {
        if (isText(item[field]))
          checkMarkdown(item[field], `${itemWhere} ${field}`, report, { prose: true });
        else report.fail(`${itemWhere}: ${field} is empty`);
      }
    });
  }

  sections.forEach((section, index) => {
    if (!isObject(section)) {
      report.fail(`section ${index + 1} is not an object`);
      return;
    }
    const where = `section ${isText(section.id) ? section.id : index + 1}`;
    if (!isText(section.id) || !KEBAB.test(section.id)) {
      report.fail(`${where}: id must be kebab-case`);
    } else if (ids.has(section.id)) {
      report.fail(`${where}: duplicate section id`);
    } else {
      ids.add(section.id);
    }

    if (!isText(section.title)) report.fail(`${where}: title is empty`);
    else checkMarkdown(section.title, `${where} title`, report, { prose: true, inline: true });

    if (!isText(section.body)) {
      report.fail(`${where}: body is empty`);
    } else {
      count += words(section.body);
      checkMarkdown(section.body, `${where} body`, report, { prose: true });
    }

    if (section.math !== undefined) {
      if (!isText(section.math)) report.fail(`${where}: math is present but empty`);
      else checkMarkdown(section.math, `${where} math`, report, { prose: true });
    }

    checkPractice(section, where);

    if (list(section.refs).length === 0) report.fail(`${where}: refs is missing or empty`);
    for (const ref of list(section.refs)) {
      if (typeof ref !== "string" || !Object.hasOwn(chapter.sections, ref)) {
        report.fail(
          `${where}: ref ${JSON.stringify(ref)} is not a section of chapter ${chapter.nn}`,
        );
      }
    }
  });

  if (!ids.has(lesson.labAfter)) {
    report.fail(`labAfter ${JSON.stringify(lesson.labAfter)} is not a section id`);
  }
  if (lesson.pauseAfter !== undefined && !ids.has(lesson.pauseAfter)) {
    report.fail(`pauseAfter ${JSON.stringify(lesson.pauseAfter)} is not a section id`);
  }
  // The page gives each exercise the id section-practice, which must stay unique.
  for (const { where, id } of anchors) {
    if (ids.has(id)) report.fail(`${where}: its page id ${id} is also a section id`);
  }
  if (count < MIN_WORDS || count > MAX_WORDS) {
    report.warn(`section bodies have ${count} words, target is ${MIN_WORDS} to ${MAX_WORDS}`);
  }
  if (exercises > 0 && optional === exercises) {
    report.fail(`all ${exercises} exercises are optional, needs at least one required`);
  }
  return { sectionIds: ids, words: count, exercises, optional };
}

/** `sectionIds` is null when the lesson is unavailable, so anchors stay unchecked. */
export function checkQuiz(quiz, chapter, sectionIds, report) {
  const { nn } = chapter;
  const ids = new Set();
  const singles = { total: 0, longest: 0 };

  function checkItem(item, where) {
    if (!isText(item.id) || !item.id.startsWith(`c${nn}-`)) {
      report.fail(`${where}: id must start with c${nn}-`);
    }
    if (ids.has(item.id)) report.fail(`${where}: duplicate id`);
    ids.add(item.id);
    if (!isText(item.concept)) report.fail(`${where}: concept is empty`);
    if (!DIFFICULTIES.includes(item.difficulty)) {
      report.fail(
        `${where}: difficulty ${JSON.stringify(item.difficulty)} is not one of ${DIFFICULTIES.join(", ")}`,
      );
    }

    const refs = list(item.sourceRefs);
    const book = /^SRT3 §(\d+\.\d+)$/.exec(refs[0]);
    const prefix = `/chapter/${nn}#`;
    if (refs.length !== 2 || !book || typeof refs[1] !== "string" || !refs[1].startsWith(prefix)) {
      report.fail(`${where}: sourceRefs must be exactly ["SRT3 §x.y", "${prefix}section-id"]`);
      return;
    }
    if (!Object.hasOwn(chapter.sections, book[1])) {
      report.fail(`${where}: §${book[1]} is not a section of chapter ${nn}`);
    }
    if (sectionIds && !sectionIds.has(refs[1].slice(prefix.length))) {
      report.fail(`${where}: ${refs[1]} does not match a lesson section`);
    }
  }

  function checkPointers(text, where) {
    if (!isText(text)) return;
    for (const phrase of findOptionPointers(text)) {
      report.fail(
        `${where}: "${phrase}" points at an option by letter or place, but options are shuffled`,
      );
    }
  }

  function warnDisplayMath(text, where) {
    if (isText(text) && text.includes("$$")) report.warn(`${where}: use $ instead of $$ in a quiz`);
  }

  function checkQuestion(question, where) {
    checkItem(question, where);
    warnDisplayMath(question.prompt, `${where} prompt`);
    warnDisplayMath(question.explanation, `${where} explanation`);
    checkPointers(question.prompt, `${where} prompt`);
    checkPointers(question.explanation, `${where} explanation`);
    if (isText(question.prompt)) checkMarkdown(question.prompt, `${where} prompt`, report);
    else report.fail(`${where}: prompt is empty`);
    const explanation = isText(question.explanation) ? question.explanation.trim() : "";
    if (explanation.length < MIN_EXPLANATION) {
      report.fail(
        `${where}: explanation has ${explanation.length} characters, needs ${MIN_EXPLANATION}`,
      );
    }
    checkMarkdown(explanation, `${where} explanation`, report);

    const mode = question.answerMode ?? "single";
    if (!Object.hasOwn(STANDALONE_MODES, mode)) {
      report.fail(`${where}: unknown answerMode ${JSON.stringify(mode)}`);
      return;
    }

    if (mode === "numeric") {
      const answers = [question.correctAnswer].flat();
      if (answers.length === 0 || !answers.every(Number.isFinite)) {
        report.fail(`${where}: correctAnswer must be a number or a list of numbers`);
      }
      // A typed "1,200" is read as two numbers, so large answers get marked wrong.
      if (answers.some((answer) => Math.abs(answer) >= 1000)) {
        report.warn(
          `${where}: correctAnswer is 1000 or more, a typed thousands separator is marked wrong`,
        );
      }
      if (!Number.isFinite(question.tolerance) || question.tolerance < 0) {
        report.fail(`${where}: numeric tolerance is missing or invalid`);
      }
      checkMarkdown(question.answerLabel, `${where} answerLabel`, report, { inline: true });
      return;
    }

    const options = list(question.options);
    if (options.map((option) => option?.id).join() !== OPTION_IDS.join()) {
      report.fail(`${where}: needs four options with ids a, b, c, d`);
    }
    const texts = options.map((option) =>
      isText(option?.text) ? option.text.trim().replace(/\s+/g, " ") : "",
    );
    if (texts.includes("")) report.fail(`${where}: an option has no text`);
    if (new Set(texts).size !== texts.length) report.fail(`${where}: duplicate option text`);
    options.forEach((option) => {
      const optionWhere = `${where} option ${option?.id}`;
      warnDisplayMath(option?.text, optionWhere);
      checkPointers(option?.text, optionWhere);
      checkMarkdown(option?.text, optionWhere, report, { inline: true });
    });

    const keys = mode === "multiple" ? list(question.correctOptionIds) : [question.correctOptionId];
    if (keys.length === 0) {
      // The session engine cannot reload a select-all with an empty key.
      report.fail(`${where}: needs at least one correct option`);
    } else if (
      new Set(keys).size !== keys.length ||
      !keys.every((key) => OPTION_IDS.includes(key))
    ) {
      report.fail(
        `${where}: ${mode === "multiple" ? "correctOptionIds" : "correctOptionId"} is not a valid key`,
      );
    } else if (mode === "single") {
      const correct = options.findIndex((option) => option?.id === keys[0]);
      singles.total += 1;
      if (texts.every((text, index) => index === correct || text.length < texts[correct]?.length)) {
        singles.longest += 1;
      }
    }
  }

  if (quiz.lectureId !== chapter.id) {
    report.fail(`quiz lectureId is ${JSON.stringify(quiz.lectureId)}, needs ${chapter.id}`);
  }

  const label = (item, fallback) => (isText(item.id) ? item.id : fallback);
  const modes = { single: 0, multiple: 0, numeric: 0 };
  list(quiz.questions).forEach((question, index) => {
    if (!isObject(question)) {
      report.fail(`question ${index + 1} is not an object`);
      return;
    }
    const mode = question.answerMode ?? "single";
    if (Object.hasOwn(modes, mode)) modes[mode] += 1;
    checkQuestion(question, label(question, `question ${index + 1}`));
  });
  if (Object.entries(STANDALONE_MODES).some(([mode, needed]) => modes[mode] < needed)) {
    const { single, multiple, numeric } = STANDALONE_MODES;
    report.fail(
      `quiz has ${list(quiz.questions).length} standalone questions (${modes.single} single, ${modes.multiple} multiple, ${modes.numeric} numeric), needs at least ${single} single, ${multiple} multiple and ${numeric} numeric`,
    );
  }

  const bundles = list(quiz.bundles);
  if (bundles.length < MIN_BUNDLES) {
    report.fail(`quiz has ${bundles.length} bundles, needs at least ${MIN_BUNDLES}`);
  }
  bundles.forEach((bundle, index) => {
    if (!isObject(bundle)) {
      report.fail(`bundle ${index + 1} is not an object`);
      return;
    }
    const where = label(bundle, `bundle ${index + 1}`);
    checkItem(bundle, where);
    for (const field of ["scenario", "setup"]) {
      checkPointers(bundle[field], `${where} ${field}`);
      if (isText(bundle[field])) checkMarkdown(bundle[field], `${where} ${field}`, report);
      else report.fail(`${where}: ${field} is empty`);
    }
    const parts = list(bundle.parts);
    if (parts.length !== BUNDLE_PARTS) {
      report.fail(`${where}: has ${parts.length} parts, needs ${BUNDLE_PARTS}`);
    }
    parts.forEach((part, partIndex) => {
      if (isObject(part)) checkQuestion(part, label(part, `${where} part ${partIndex + 1}`));
      else report.fail(`${where}: part ${partIndex + 1} is not an object`);
    });
  });

  if (singles.total > 0 && singles.longest / singles.total > LONGEST_SHARE) {
    report.warn(
      `the correct option is the longest in ${singles.longest} of ${singles.total} single-answer items`,
    );
  }
}

export function checkLab(source, report) {
  if (!/^\s*(['"])use client\1/.test(source)) report.fail("lab must start with 'use client'");
  if (!/^export\s+default\b|^export\s*\{[^}]*\bas\s+default\b/m.test(source)) {
    report.fail("lab has no default export");
  }
}

const isPrivate = (name) => PRIVATE_WORDS.has(createHash("sha256").update(name).digest("hex"));

/**
 * Every private name or local path in `text`, as { line, word }. Words are runs
 * of letters, so a handle still matches with digits after it.
 */
export function findPrivateStrings(text) {
  return text.split("\n").flatMap((content, index) => {
    const tokens = content.match(/[A-Za-z]+/g) ?? [];
    const pairs = [...content.matchAll(/(?<![A-Za-z])([A-Za-z]+)(?=\s+([A-Za-z]+))/g)].map(
      ([, first, second]) => `${first} ${second}`,
    );
    const found = [...tokens, ...pairs].filter(isPrivate);
    if (content.includes(PRIVATE_PATH)) found.push(PRIVATE_PATH);
    return found.map((word) => ({ line: index + 1, word }));
  });
}

function filesUnder(path) {
  if (!existsSync(path)) return [];
  return readdirSync(path, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && TEXT_FILES.has(extname(entry.name)))
    .map((entry) => join(entry.parentPath, entry.name));
}

function scanFiles(files, root, report) {
  for (const file of files) {
    for (const { line, word } of findPrivateStrings(readFileSync(file, "utf8"))) {
      report.fail(`private string "${word}" at ${relative(root, file)}:${line}`);
    }
  }
}

export function verifyChapter(chapter, root = ROOT) {
  const report = createReport();
  const folder = join(root, "content", chapter.nn);
  const labFile = join(root, "src/labs", `${chapter.nn}.tsx`);

  const lesson = readJson(join(folder, "lesson.json"), "lesson.json", report);
  const checked = lesson ? checkLesson(lesson, chapter, report) : null;
  const quiz = readJson(join(folder, "quiz.json"), "quiz.json", report);
  if (quiz) checkQuiz(quiz, chapter, checked?.sectionIds ?? null, report);

  const hasLab = existsSync(labFile);
  if (hasLab) checkLab(readFileSync(labFile, "utf8"), report);
  else report.fail(`src/labs/${chapter.nn}.tsx is missing`);

  scanFiles([...filesUnder(folder), ...(hasLab ? [labFile] : [])], root, report);
  return {
    nn: chapter.nn,
    words: checked?.words ?? null,
    exercises: checked?.exercises ?? 0,
    optional: checked?.optional ?? 0,
    ...report,
  };
}

/** Private-string scan of everything in content/ and src/ outside the chapters. */
export function verifyShared(chapters, root = ROOT) {
  const report = createReport();
  const owned = new Set(chapters.map(({ nn }) => join(root, "src/labs", `${nn}.tsx`)));
  const folders = chapters.map(({ nn }) => join(root, "content", nn, "/"));
  const files = [...filesUnder(join(root, "content")), ...filesUnder(join(root, "src"))].filter(
    (file) => !owned.has(file) && !folders.some((folder) => file.startsWith(folder)),
  );
  scanFiles(files, root, report);
  return { nn: "shared", words: null, ...report };
}

function main(args) {
  const usage = "Usage: verify-content.mjs [--chapter NN] [--strict]";
  let strict = false;
  let only = null;
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === "--strict") strict = true;
    else if (args[index] === "--chapter" && args[index + 1]) {
      only = args[index + 1].padStart(2, "0");
      index += 1;
    } else {
      console.error(usage);
      return 2;
    }
  }

  const all = catalogChapters();
  const chapters = only ? all.filter(({ nn }) => nn === only) : all;
  if (chapters.length === 0) {
    console.error(`No chapter ${only}. ${usage}`);
    return 2;
  }

  const results = chapters.map((chapter) => verifyChapter(chapter));
  if (!only) results.push(verifyShared(all));

  const broken = ({ failures, warnings }) => failures.length > 0 || (strict && warnings.length > 0);
  for (const result of results) {
    const { nn, words: count, exercises, optional, failures, warnings } = result;
    const name = nn === "shared" ? "shared files" : `chapter ${nn}`;
    const size =
      count === null ? "" : `, ${count} words, ${exercises} exercises (${optional} optional)`;
    console.log(
      `${broken(result) ? "FAIL" : "ok  "} ${name}: ${failures.length} failures, ${warnings.length} warnings${size}`,
    );
    for (const message of failures) console.log(`       fail  ${message}`);
    for (const message of warnings) console.log(`       warn  ${message}`);
  }

  const failed = results.filter(broken).length;
  console.log(
    failed ? `\n${failed} of ${results.length} checks failed.` : "\nContent checks passed.",
  );
  return failed ? 1 : 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
