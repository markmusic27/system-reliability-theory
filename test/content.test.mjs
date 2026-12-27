import assert from "node:assert/strict";
import test from "node:test";

import {
  catalogChapters,
  checkLab,
  checkLesson,
  checkMarkdown,
  checkQuiz,
  createReport,
  findPrivateStrings,
  verifyChapter,
  verifyShared,
} from "../scripts/verify-content.mjs";

const chapters = catalogChapters();

for (const chapter of chapters) {
  test(`chapter ${chapter.nn} content passes the verifier`, () => {
    const { failures } = verifyChapter(chapter);
    assert.ok(failures.length === 0, `\n${failures.join("\n")}`);
  });
}

test("shared files in content/ and src/ hold no private strings", () => {
  assert.deepEqual(verifyShared(chapters).failures, []);
});

// The rest proves the verifier itself catches what it claims to, using a small
// synthetic chapter that does not depend on the authored content.
const chapter = { id: "chapter-01", nn: "01", sections: { "1.1": {}, "1.10": {} } };
const sourceRefs = ["SRT3 §1.10", "/chapter/01#part-1"];

function makeLesson() {
  return {
    hook: "Hook",
    prediction: "Prediction",
    sections: Array.from({ length: 4 }, (_, index) => ({
      id: `part-${index + 1}`,
      title: `Part ${index + 1}`,
      refs: ["1.1"],
      body: `Costs \\$5 when $x<1$. ${"word ".repeat(400)}`,
      math: "$$\n\\frac{1}{2}\n$$",
      practice: [{ id: `try-${index + 1}`, prompt: "Find $x$.", solution: "It is $1$." }],
    })),
    labAfter: "part-2",
    pauseAfter: "part-2",
    debrief: "Debrief",
    decision: "Decision",
    modelAnswer: "Answer",
  };
}

function makeQuestion(id, answerMode) {
  const shared = {
    id: `c01-${id}`,
    concept: "Concept",
    difficulty: "exam",
    prompt: "Prompt",
    explanation: "Because ".repeat(12),
    sourceRefs,
    answerMode,
  };
  if (answerMode === "numeric") return { ...shared, correctAnswer: 2, tolerance: 0.1 };
  const options = ["a", "b", "c", "d"].map((key) => ({ id: key, text: `Option ${key}` }));
  return answerMode === "multiple"
    ? { ...shared, options, correctOptionIds: ["a", "c"] }
    : { ...shared, options, correctOptionId: "b" };
}

function makeQuiz() {
  const modes = [
    ...Array(6).fill("single"),
    ...Array(3).fill("multiple"),
    ...Array(6).fill("numeric"),
  ];
  return {
    lectureId: "chapter-01",
    questions: modes.map((mode, index) => makeQuestion(`q${index}`, mode)),
    bundles: [1, 2, 3].map((number) => ({
      id: `c01-b${number}`,
      concept: "Concept",
      difficulty: "exam",
      scenario: "Scenario",
      setup: "Setup",
      sourceRefs,
      parts: [makeQuestion(`b${number}-a`, "single"), makeQuestion(`b${number}-b`, "numeric")],
    })),
  };
}

function lessonReport(change = () => {}) {
  const lesson = makeLesson();
  change(lesson);
  const report = createReport();
  checkLesson(lesson, chapter, report);
  return report;
}

function quizReport(change = () => {}) {
  const quiz = makeQuiz();
  change(quiz);
  const report = createReport();
  checkQuiz(quiz, chapter, new Set(["part-1"]), report);
  return report;
}

function markdownReport(source) {
  const report = createReport();
  checkMarkdown(source, "text", report, { prose: true });
  return report;
}

test("the synthetic lesson and quiz pass cleanly", () => {
  for (const { failures, warnings } of [lessonReport(), quizReport()]) {
    assert.deepEqual({ failures, warnings }, { failures: [], warnings: [] });
  }
});

for (const [name, change, expected] of [
  ["a missing hook", (lesson) => delete lesson.hook, /hook is missing/],
  ["too few sections", (lesson) => lesson.sections.pop(), /3 sections/],
  ["no sections at all", (lesson) => delete lesson.sections, /0 sections/],
  ["a repeated section id", (lesson) => (lesson.sections[1].id = "part-1"), /duplicate section id/],
  ["an id that is not kebab-case", (lesson) => (lesson.sections[0].id = "Part_1"), /kebab-case/],
  ["an empty body", (lesson) => (lesson.sections[0].body = " "), /body is empty/],
  ["a reference outside the chapter", (lesson) => (lesson.sections[0].refs = ["1.2"]), /ref "1\.2"/],
  ["too many sections", (lesson) => lesson.sections.push(...makeLesson().sections, ...makeLesson().sections), /12 sections, needs 4 to 10/],
  ["a dangling labAfter", (lesson) => (lesson.labAfter = "nowhere"), /labAfter/],
  ["a dangling pauseAfter", (lesson) => (lesson.pauseAfter = "nowhere"), /pauseAfter/],
  ["practice that is not an array", (lesson) => (lesson.sections[0].practice = {}), /practice must be an array/],
  ["a practice id that is not kebab-case", (lesson) => (lesson.sections[0].practice[0].id = "Try_1"), /practice Try_1: id must be kebab-case/],
  ["a practice id repeated in another section", (lesson) => (lesson.sections[1].practice[0].id = "try-1"), /duplicate practice id/],
  ["an exercise that shares a section's page id", (lesson) => (lesson.sections[1].id = "part-1-try-1"), /also a section id/],
  ["an empty exercise prompt", (lesson) => (lesson.sections[0].practice[0].prompt = ""), /try-1: prompt is empty/],
  ["a missing exercise solution", (lesson) => delete lesson.sections[0].practice[0].solution, /try-1: solution is empty/],
  ["broken math in a solution", (lesson) => (lesson.sections[0].practice[0].solution = "$\\frac{1$"), /try-1 solution: KaTeX error/],
]) {
  test(`the lesson check catches ${name}`, () => {
    assert.match(lessonReport(change).failures.join("\n"), expected);
  });
}

test("practice and pauseAfter are optional, and exercises stay out of the word count", () => {
  const lesson = makeLesson();
  const full = checkLesson(lesson, chapter, createReport());
  assert.equal(full.exercises, 4);
  delete lesson.pauseAfter;
  for (const section of lesson.sections) delete section.practice;
  const report = createReport();
  const bare = checkLesson(lesson, chapter, report);
  assert.deepEqual(report.failures, []);
  assert.equal(bare.exercises, 0);
  assert.equal(bare.words, full.words);
});

test("a bank may hold more than the minimum", () => {
  const { failures } = quizReport((quiz) => {
    quiz.questions.push(makeQuestion("extra", "numeric"), makeQuestion("extra-2", "single"));
    quiz.bundles.push({ ...quiz.bundles[0], id: "c01-b4", parts: [makeQuestion("b4-a", "single"), makeQuestion("b4-b", "numeric")] });
  });
  assert.deepEqual(failures, []);
});

test("a short lesson is a warning, not a failure", () => {
  const { failures, warnings } = lessonReport((lesson) => {
    for (const section of lesson.sections) section.body = "Short.";
  });
  assert.deepEqual(failures, []);
  assert.match(warnings.join("\n"), /4 words/);
});

for (const [name, change, expected] of [
  ["a wrong lectureId", (quiz) => (quiz.lectureId = "chapter-02"), /lectureId/],
  ["too few single-answer questions", (quiz) => (quiz.questions[0] = makeQuestion("q0", "numeric")), /5 single.*needs at least 6 single, 3 multiple and 6 numeric/],
  ["too few numeric questions", (quiz) => quiz.questions.pop(), /5 numeric.*needs at least/],
  ["a missing bundle", (quiz) => quiz.bundles.pop(), /2 bundles/],
  ["no bundles at all", (quiz) => delete quiz.bundles, /0 bundles/],
  ["a third bundle part", (quiz) => quiz.bundles[0].parts.push(makeQuestion("x", "single")), /3 parts/],
  ["a repeated id", (quiz) => (quiz.bundles[0].parts[0].id = "c01-q0"), /duplicate id/],
  ["an unprefixed id", (quiz) => (quiz.questions[0].id = "c02-q0"), /must start with c01-/],
  ["a missing option", (quiz) => quiz.questions[0].options.pop(), /four options/],
  ["repeated option text", (quiz) => (quiz.questions[0].options[0].text = "Option  b"), /duplicate option/],
  ["a missing select-all key", (quiz) => delete quiz.questions[6].correctOptionIds, /at least one correct option/],
  ["an invalid single key", (quiz) => (quiz.questions[0].correctOptionId = "e"), /not a valid key/],
  ["an empty select-all key", (quiz) => (quiz.questions[6].correctOptionIds = []), /at least one correct option/],
  ["a missing tolerance", (quiz) => delete quiz.questions[9].tolerance, /tolerance/],
  ["a numeric answer stored as text", (quiz) => (quiz.questions[9].correctAnswer = "2"), /correctAnswer/],
  ["a short explanation", (quiz) => (quiz.questions[0].explanation = "Because."), /8 characters/],
  ["an unknown difficulty", (quiz) => (quiz.questions[0].difficulty = "hard"), /difficulty "hard"/],
  ["a made-up book section", (quiz) => (quiz.questions[0].sourceRefs = ["SRT3 §1.2", sourceRefs[1]]), /§1\.2 is not/],
  ["a dangling lesson anchor", (quiz) => (quiz.questions[0].sourceRefs = [sourceRefs[0], "/chapter/01#gone"]), /#gone does not match/],
  ["an extra source reference", (quiz) => (quiz.questions[0].sourceRefs = [...sourceRefs, "x"]), /must be exactly/],
]) {
  test(`the quiz check catches ${name}`, () => {
    assert.match(quizReport(change).failures.join("\n"), expected);
  });
}

test("a correct option that is usually the longest is a warning", () => {
  const { failures, warnings } = quizReport((quiz) => {
    for (const question of quiz.questions.slice(0, 6)) question.options[1].text += " and more";
  });
  assert.deepEqual(failures, []);
  assert.match(warnings.join("\n"), /longest in 6 of 9/);
});

test("quiz math in $$ and answers of 1000 or more are warnings", () => {
  const { failures, warnings } = quizReport((quiz) => {
    quiz.questions[0].prompt = "Find $$x$$";
    quiz.questions[0].explanation += "$$x$$";
    quiz.questions[0].options[0].text = "$$x$$";
    quiz.questions[9].correctAnswer = 1000;
    quiz.questions[10].correctAnswer = [2, 1200];
    quiz.questions[11].correctAnswer = 999;
  });
  assert.deepEqual(failures, []);
  assert.equal(warnings.filter((warning) => warning.includes("instead of $$")).length, 3);
  assert.equal(warnings.filter((warning) => warning.includes("1000 or more")).length, 2);
});

test("display math is checked the way the site normalizes it", () => {
  // Unnormalized, the first swallows the text after it and \\tag is an error inline.
  for (const source of ["So\n\n$$a=b\n=c$$\n\nand $x$", "So $$x \\tag{1}$$ here"]) {
    assert.deepEqual(markdownReport(source).failures, []);
  }
  assert.match(markdownReport("So $$\\frac{1$$ here").failures.join(), /KaTeX error/);
});

for (const [name, source, expected] of [
  ["an unclosed $", "Take $x+1 here", /unbalanced \$/],
  ["an unclosed $$", "$$\nx+1", /unbalanced \$\$/],
  ["invalid KaTeX", "Take $\\frac{1$ here", /KaTeX error/],
  ["prices read as math", "Spend $5 and then $7", /escape the dollar sign/],
  ["inline HTML", "Press <b>stop</b>", /raw HTML/],
]) {
  test(`the Markdown check catches ${name}`, () => {
    assert.match(markdownReport(source).failures.join("\n"), expected);
  });
}

test("only semicolons in prose are flagged", () => {
  assert.equal(markdownReport("Stop; then go").warnings.length, 1);
  const { failures, warnings } = markdownReport("Use $\\Pr(T;\\theta)$ and `a;b` for \\$5");
  assert.deepEqual({ failures, warnings }, { failures: [], warnings: [] });
});

test("the lab check needs a client directive and a default export", () => {
  const failures = (source) => {
    const report = createReport();
    checkLab(source, report);
    return report.failures;
  };
  assert.deepEqual(failures("'use client'\nexport default function Lab() {}"), []);
  assert.equal(failures("export const Lab = 1").length, 2);
});

test("private strings match whole names, case-sensitively, and local paths", () => {
  // Joined here so the names stay out of this file too.
  const home = ["", "Users", "someone"].join("/");
  const name = ["Vien", "na"].join("");
  const first = "Mark";
  const full = [first, "Music"].join(" ");
  const handle = ["mark", "music"].join("");
  assert.deepEqual(findPrivateStrings(`ok\n${name}'s rig\n${home}\nby ${full}.\n@${handle}27`), [
    { line: 2, word: name },
    { line: 3, word: "/Users/" },
    { line: 4, word: full },
    { line: 5, word: handle },
  ]);
  assert.deepEqual(
    findPrivateStrings(`${name}s ${name.toLowerCase()} general market\n${first} the cable, ${first}, Music`),
    [],
  );
});
