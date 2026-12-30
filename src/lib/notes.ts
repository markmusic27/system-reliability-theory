import { Extension, Node, type AnyExtension, type JSONContent } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { MarkdownManager } from "@tiptap/markdown";
import type { Node as PMNode } from "@tiptap/pm/model";
import { type EditorState, Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import katex from "katex";
import { findMath, mathAt, type MathSpan } from "./math.ts";

/**
 * Markdown the editor has no node for, such as a table or an image, kept exactly as written.
 * It shows as its source and goes back into the note unchanged.
 */
function kept(token: string, inline = false) {
  const name = "kept" + token[0].toUpperCase() + token.slice(1);
  const tag = inline ? "code" : "pre";
  return Node.create({
    name,
    group: inline ? "inline" : "block",
    inline,
    atom: true,
    addAttributes: () => ({ raw: { default: "" } }),
    parseHTML: () => [
      { tag: `${tag}[data-kept="${token}"]`, getAttrs: (el) => ({ raw: el.textContent ?? "" }) },
    ],
    renderHTML: ({ node }) => [
      tag,
      { "data-kept": token, title: "Kept as written" },
      node.attrs.raw,
    ],
    markdownTokenName: token,
    parseMarkdown: (t) => ({ type: name, attrs: { raw: (t.raw ?? "").replace(/\s+$/, "") } }),
    renderMarkdown: (node) => node.attrs?.raw ?? "",
  });
}

/**
 * TeX between dollar signs, and `\$`, stay as typed: Markdown would read `\,` as an escaped comma,
 * but the lessons' math renderer reads it as TeX.
 */
const MathText = Extension.create({
  name: "mathText",
  priority: 1000,
  markdownTokenName: "mathText",
  markdownTokenizer: {
    name: "mathText",
    level: "inline",
    start: (src) => src.search(/\\?\$/),
    tokenize: (src) => {
      const raw = src.startsWith("\\$")
        ? "\\$"
        : src[0] === "$"
          ? src.slice(0, mathAt(src, 0)?.to ?? 0)
          : "";
      if (raw) return { type: "mathText", raw, text: raw };
    },
  },
  parseMarkdown: (token) => ({ type: "text", text: token.raw }),
  addKeyboardShortcuts() {
    return {
      // Enter inside display math, or after an opening `$$`, starts a new line of TeX, not a new paragraph.
      Enter: ({ editor }) => {
        const { empty, $from } = editor.state.selection;
        if (!empty || !$from.parent.isTextblock || $from.parent.type.spec.code) return false;
        const at = $from.parentOffset;
        const scan = blockText($from.parent);
        const open = /^\$\$/.test(scan) && mathAt(scan.slice(0, at), 0) === null;
        if (!open && !findMath(scan).some((m) => m.display && m.from < at && at < m.to))
          return false;
        return editor.commands.setHardBreak();
      },
    };
  },
  addProseMirrorPlugins() {
    return [mathPreview()];
  },
});

/**
 * A textblock's text, one character per position. A line break is a newline, since the editor
 * turns typed newlines into line breaks. Inline code and anything else that isn't text,
 * such as a kept image, become `\0`, where math can't be.
 */
function blockText(block: PMNode) {
  let text = "";
  block.forEach((child) => {
    if (child.type.name === "hardBreak") text += "\n";
    else
      text +=
        child.isText && !child.marks.some((m) => m.type.spec.code)
          ? child.text
          : "\0".repeat(child.nodeSize);
  });
  return text;
}

type Shown = { focused: boolean; spans: MathSpan[]; decorations: DecorationSet };
const previewKey = new PluginKey<Shown>("mathPreview");
const typeset = new Map<string, string>();

/** KaTeX's HTML for a span, or null if KaTeX can't read it at all. */
function render(tex: string, display: boolean) {
  const key = (display ? "D" : "I") + tex;
  let html = typeset.get(key);
  if (html === undefined) {
    try {
      html = katex.renderToString(tex, {
        displayMode: display,
        throwOnError: false,
        strict: false,
        trust: false,
        errorColor: "var(--destructive)",
      });
    } catch {
      return null;
    }
    if (typeset.size > 500) typeset.clear();
    typeset.set(key, html);
  }
  return html;
}

/** The math in a document, with positions, outside code blocks. */
function docMath(doc: PMNode) {
  const spans: MathSpan[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    if (!node.type.spec.code)
      for (const m of findMath(blockText(node)))
        spans.push({ ...m, from: pos + 1 + m.from, to: pos + 1 + m.to });
    return false;
  });
  return spans;
}

/**
 * Math is typeset in place of its TeX, and shows its TeX again while the caret is in it or at its edge.
 * The TeX stays the document's text, so Markdown, undo and copying all see what was typed.
 */
function decorate(state: EditorState, spans: MathSpan[], focused: boolean) {
  const { from: start, to: end } = state.selection;
  const decorations: Decoration[] = [];
  for (const m of spans) {
    const touched = (start >= m.from && start <= m.to) || (end >= m.from && end <= m.to);
    const html = focused && touched ? null : render(m.tex, m.display);
    if (html === null) {
      decorations.push(Decoration.inline(m.from, m.to, { class: "note-math-source" }));
      continue;
    }
    decorations.push(
      Decoration.widget(
        m.from,
        () => {
          const el = document.createElement("span");
          el.className = m.display ? "note-math note-math-display" : "note-math";
          el.contentEditable = "false";
          el.innerHTML = html;
          return el;
        },
        { key: `${m.display ? "D" : "I"}${m.tex}`, side: -1, ignoreSelection: true },
      ),
      Decoration.inline(m.from, m.to, { class: "note-math-hidden" }),
    );
  }
  return DecorationSet.create(state.doc, decorations);
}

function mathPreview() {
  return new Plugin<Shown>({
    key: previewKey,
    state: {
      init: (_, state) => {
        const spans = docMath(state.doc);
        return { focused: false, spans, decorations: decorate(state, spans, false) };
      },
      apply: (tr, shown, _, state) => {
        const focused = tr.getMeta(previewKey) ?? shown.focused;
        if (!tr.docChanged && !tr.selectionSet && focused === shown.focused) return shown;
        const spans = tr.docChanged ? docMath(state.doc) : shown.spans;
        return { focused, spans, decorations: decorate(state, spans, focused) };
      },
    },
    props: {
      decorations: (state) => previewKey.getState(state)?.decorations,
      // Typing inside math is TeX, so no Markdown shortcut such as `*x*` turns part of it into italics.
      handleTextInput(view, from, to, text) {
        const inside = previewKey
          .getState(view.state)
          ?.spans.some((m) => m.from < from && to < m.to);
        if (!inside) return false;
        view.dispatch(view.state.tr.insertText(text, from, to));
        return true;
      },
      handleDOMEvents: {
        focus: (view) => {
          view.dispatch(view.state.tr.setMeta(previewKey, true));
          return false;
        },
        blur: (view) => {
          view.dispatch(view.state.tr.setMeta(previewKey, false));
          return false;
        },
        // A click on typeset math opens its TeX, with the caret before the closing dollar.
        mousedown: (view, event) => {
          const el = (event.target as Element | null)?.closest?.(".note-math");
          if (!el || !view.editable) return false;
          const at = view.posAtDOM(el, 0);
          const m = previewKey.getState(view.state)?.spans.find((s) => s.from === at);
          if (!m) return false;
          event.preventDefault();
          view.dispatch(
            view.state.tr.setSelection(
              TextSelection.create(view.state.doc, m.to - (m.display ? 2 : 1)),
            ),
          );
          view.focus();
          return true;
        },
      },
    },
  });
}

/** Backspace at the start of a heading, code block or quote turns it back into a paragraph, as in Notion. */
const Unwrap = Extension.create({
  name: "unwrap",
  priority: 1000,
  addKeyboardShortcuts() {
    return {
      Backspace: ({ editor }) => {
        const { empty, $from } = editor.state.selection;
        if (!empty || $from.parentOffset > 0) return false;
        const block = $from.parent.type.name;
        if (block === "heading" || block === "codeBlock") return editor.commands.setParagraph();
        if ($from.depth > 1 && $from.node(-1).type.name === "blockquote" && $from.index(-1) === 0)
          return editor.commands.lift("blockquote");
        return false;
      },
    };
  },
});

/**
 * What a note can hold. Underline has no Markdown form, and the trailing paragraph
 * would change a note just by opening it, so both are left out.
 */
export const noteExtensions: AnyExtension[] = [
  StarterKit.configure({ underline: false, trailingNode: false, link: { openOnClick: false } }),
  TaskList,
  TaskItem.configure({ nested: true }),
  kept("table"),
  kept("image", true),
  MathText,
  Unwrap,
];

/** Plain text, outside code: undo the escapes Markdown doesn't need. */
function tidyText(text: string, before: string) {
  return (
    text
      .replace(/&amp;(?!#?\w+;)/g, "&")
      .replace(/&lt;(?![A-Za-z/!?])/g, "<")
      // A > that starts a line would make a quote.
      .replace(/&gt;/g, (m, at: number) =>
        /[^\s>*+\-\d.)]/.test(before + text.slice(0, at)) ? ">" : m,
      )
      // A backslash before anything but punctuation is already a backslash, as in `\lambda`.
      .replace(/\\\\(?=[^\s!-/:-@[-`{-~\uE000])/g, "\\")
  );
}

/**
 * The serializer writes `&`, `<` and `>` as entities and backslash-escapes `\`, `*` and `_`
 * everywhere, so `R&D` would be saved as `R&amp;D`. Put back what reads the same unescaped.
 * Code is left alone.
 */
export function tidyMarkdown(markdown: string) {
  let fence = "";
  return markdown
    .split("\n")
    .map((line) => {
      const open = line.match(/^\s*(`{3,}|~{3,})/)?.[1];
      if (fence) {
        if (
          open &&
          open[0] === fence[0] &&
          open.length >= fence.length &&
          !line.trim().slice(open.length)
        )
          fence = "";
        return line;
      }
      if (open) {
        fence = open;
        return line;
      }
      let out = "";
      for (const [whole, ticks, text] of line.matchAll(/(`+)[^`]*?\1(?!`)|([^`]+|`+)/g)) {
        out += ticks ? whole : tidyText(text, out);
      }
      return out;
    })
    .join("\n");
}

/**
 * Math, and `\$`, swapped for placeholders the serializer won't escape, kept in `held`.
 * A span is cut where its text changes marks, so each piece keeps its own, and a line break
 * inside one is held as the newline it reads as.
 */
function holdMath(node: JSONContent, held: string[]): JSONContent {
  const content = node.content;
  if (!content || node.type === "codeBlock") return node;
  if (!content.some((c) => c.type === "text"))
    return { ...node, content: content.map((c) => holdMath(c, held)) };
  const isText = (c: JSONContent) => c.type === "text" && !c.marks?.some((m) => m.type === "code");
  const size = (c: JSONContent) => (c.type === "text" ? (c.text?.length ?? 0) : 1);
  const scan = content
    .map((c) => (isText(c) ? (c.text ?? "") : c.type === "hardBreak" ? "\n" : "\0".repeat(size(c))))
    .join("");
  const kept: [number, number][] = findMath(scan).map((m) => [m.from, m.to]);
  for (const m of scan.matchAll(/\\[\s\S]/g)) {
    const at = m.index ?? 0;
    if (m[0] === "\\$" && !kept.some(([a, b]) => a <= at && at < b)) kept.push([at, at + 2]);
  }
  if (!kept.length) return node;
  const hold = (text: string) => `\uE000${held.push(text) - 1}\uE001`;
  let at = 0;
  return {
    ...node,
    content: content.map((c) => {
      const start = at;
      at += size(c);
      const inside = kept.filter(([a, b]) => a < at && b > start).sort((x, y) => x[0] - y[0]);
      if (c.type === "hardBreak") return inside.length ? { type: "text", text: hold("\n") } : c;
      if (!isText(c) || !inside.length) return c;
      let text = "";
      let i = start;
      for (const [a, b] of inside) {
        const from = Math.max(a, start);
        const to = Math.min(b, at);
        text +=
          c.text!.slice(i - start, from - start) + hold(c.text!.slice(from - start, to - start));
        i = to;
      }
      return { ...c, text: text + c.text!.slice(i - start) };
    }),
  };
}

/** Put held math back. TeX over several lines gets the quote marks or list indent of the line it starts on. */
function restoreMath(markdown: string, held: string[]) {
  return markdown.replace(/\uE000(\d+)\uE001/g, (_, n: string, offset: number, whole: string) => {
    const lead = whole.slice(whole.lastIndexOf("\n", offset - 1) + 1, offset);
    const container =
      lead.match(
        /^(?:[ \t]*(?:>[ \t]?|[-*+][ \t]+(?:\[[ xX]\][ \t]+)?|\d+[.)][ \t]+))*[ \t]*/,
      )?.[0] ?? "";
    return held[Number(n)].replace(/\n/g, "\n" + container.replace(/[^>\s]/g, " "));
  });
}

let manager: MarkdownManager | undefined;
const markdown = () => (manager ??= new MarkdownManager({ extensions: noteExtensions }));

/** Markdown to the editor's document. */
export function parseNote(note: string): JSONContent {
  const doc = markdown().parse(note);
  // An empty note is one empty paragraph, where the caret and the placeholder go.
  return doc.content?.length ? doc : { type: "doc", content: [{ type: "paragraph" }] };
}

/** The editor's document to Markdown, as stored in `rec.note`. */
export function serializeNote(doc: JSONContent) {
  const held: string[] = [];
  return restoreMath(tidyMarkdown(markdown().serialize(holdMath(doc, held))), held);
}
