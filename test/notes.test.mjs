import assert from "node:assert/strict";
import test from "node:test";

import { findMath, noteForReading } from "../src/lib/math.ts";
import { parseNote, serializeNote, tidyMarkdown } from "../src/lib/notes.ts";

const roundTrip = (note) => serializeNote(parseNote(note));

test("notes written in the editor's own Markdown come back unchanged", () => {
  for (const note of [
    "",
    "plain line one\nline two\n\nsecond paragraph",
    "## Heading\n\nSome **bold**, *italic* and `code`.",
    "# Big\n\n### Small",
    "- a\n- b\n\n1. one\n2. two\n\n> quote\n\n---\n\n```\nx = 1 & <y>\n```",
    "- item\n\n  continued\n- second\n  - nested",
    "- [ ] open\n- [x] done",
    "~~struck~~ and ***both***",
    "Line  \nwith a hard break",
  ]) {
    assert.equal(roundTrip(note), note);
  }
});

test("characters that read the same unescaped are not turned into entities", () => {
  assert.equal(roundTrip("R&D asked: is a -> b < c?"), "R&D asked: is a -> b < c?");
  // These would start HTML, an entity or a quote, so they stay escaped.
  assert.equal(tidyMarkdown("&lt;tag> &amp;copy;"), "&lt;tag> &amp;copy;");
  assert.equal(
    tidyMarkdown("&gt; not a quote\n- &gt; nor here\nx &gt; y"),
    "&gt; not a quote\n- &gt; nor here\nx > y",
  );
  assert.equal(tidyMarkdown("`&amp;` stays in code"), "`&amp;` stays in code");
  assert.equal(tidyMarkdown("```\n&amp; \\*\n```"), "```\n&amp; \\*\n```");
});

test("math is kept as TeX", () => {
  const note = "MTTF $\\int_0^\\infty R(t)\\,dt$ and $5 vs $6.\n\n$$\n\\lambda_1 * t\n$$";
  assert.equal(roundTrip(note), note);
});

test("math spans follow the no-space rule, so prices stay text", () => {
  const tex = (text) => findMath(text).map((m) => (m.display ? "D:" : "I:") + m.tex);
  assert.deepEqual(tex("R $R(t)=e^{-\\lambda t}$ and $x$."), ["I:R(t)=e^{-\\lambda t}", "I:x"]);
  assert.deepEqual(tex("$$\n\\int_0^\\infty R\\,dt\n$$"), ["D:\n\\int_0^\\infty R\\,dt\n"]);
  assert.deepEqual(tex("see $$x$$ here"), ["D:x"]);
  assert.deepEqual(tex("costs $5 and $7"), []);
  assert.deepEqual(tex("$5,$10 and $ x $ and $x $"), []);
  assert.deepEqual(tex("\\$x$ y and $a\\$b$"), []);
  assert.deepEqual(tex("\\\\$x$"), ["I:x"]);
  assert.deepEqual(tex("unfinished $\\frac{1}{ and $$\n\\lambda"), []);
  assert.deepEqual(tex("no $a\nb$ across lines, nor $$a\n\nb$$ across paragraphs"), []);
  assert.deepEqual(tex("code \0\0\0 $\0$ is blanked"), []);
  const at = findMath("ab $x$");
  assert.deepEqual([at[0].from, at[0].to], [3, 6]);
});

test("math typed in the editor is saved exactly as typed", () => {
  const p = (...content) => ({ type: "doc", content: [{ type: "paragraph", content }] });
  const t = (text) => ({ type: "text", text });
  const br = { type: "hardBreak" };
  assert.equal(
    serializeNote(p(t("$$"), br, t("a_1 * b \\, c"), br, t("$$"))),
    "$$\na_1 * b \\, c\n$$",
  );
  assert.equal(
    serializeNote(p(t("$x_1$ costs $5 and \\$7, a_b"))),
    "$x_1$ costs $5 and \\$7, a\\_b",
  );
  const list = {
    type: "doc",
    content: [
      {
        type: "bulletList",
        content: [{ type: "listItem", content: p(t("$$"), br, t("a_1"), br, t("$$")).content }],
      },
    ],
  };
  assert.equal(serializeNote(list), "- $$\n  a_1\n  $$");
  for (const note of [
    "costs \\$5",
    "> $$\n> a_1 * b\n> $$",
    "- $$\n  x\n  $$",
    "x \\lambda y",
    "**$a_1$** and `$b_1$`",
  ]) {
    assert.equal(roundTrip(note), note);
  }
});

test("the Notebook escapes dollars that start no math, so it agrees with the editor", () => {
  assert.equal(noteForReading("costs $5 and $7 for $x$"), "costs \\$5 and \\$7 for $x$");
  assert.equal(
    noteForReading("\\$5 and `$a $` and\n```\n$ x\n```"),
    "\\$5 and `$a $` and\n```\n$ x\n```",
  );
  assert.equal(noteForReading("$$\nx\n$$"), "$$\nx\n$$");
});

test("tables and images the editor can't show are kept as written", () => {
  const note = '| t | R |\n|---|---|\n| 0 | 1 |\n\n![chart](/a.png "t") after';
  assert.equal(roundTrip(note), note);
});

test("other Markdown keeps its meaning in the editor's own spelling", () => {
  assert.equal(roundTrip("* a\n* b"), "- a\n- b");
  assert.equal(roundTrip("__bold__ _it_"), "**bold** *it*");
  assert.equal(roundTrip("1) first"), "1. first");
  assert.equal(roundTrip("# A\ntext"), "# A\n\ntext");
  assert.equal(roundTrip("2 * 3 and a_b"), "2 \\* 3 and a\\_b");
});

test("an empty note opens as one empty paragraph", () => {
  assert.deepEqual(parseNote(""), { type: "doc", content: [{ type: "paragraph" }] });
});
