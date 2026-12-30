/** A run of TeX in a note, from its first dollar sign to just after its last. */
export type MathSpan = { from: number; to: number; tex: string; display: boolean };

// `$$…$$` is display math. It may run over line breaks, but not a blank line, which ends the paragraph.
const DISPLAY = /\$\$([^\0]+?)\$\$/y;
// `$…$` is inline math when no space sits just inside either dollar, it holds no dollar or line break,
// it doesn't end in a backslash, and no digit follows it, so "costs $5 and $7" or "$5,$10" stay text.
const INLINE = /\$([^\s$\\\0]|[^\s$\0][^$\n\0]*?[^\s$\\\0])\$(?!\d)/y;

/** The math span that starts at `at`, if one does. */
export function mathAt(text: string, at: number): MathSpan | null {
  for (const [pattern, display] of [
    [DISPLAY, true],
    [INLINE, false],
  ] as const) {
    pattern.lastIndex = at;
    const match = pattern.exec(text);
    if (!match) continue;
    const tex = match[1];
    if (display && (!tex.trim() || /\n[ \t>]*\n/.test(tex))) continue;
    return { from: at, to: at + match[0].length, tex, display };
  }
  return null;
}

/**
 * The math in a run of text, read the way the lessons' Markdown reads it, with two differences that keep
 * prices as text: an inline span needs no space just inside its dollars, and `\$` is always a dollar sign.
 * Text that must not hold math, such as inline code, should be blanked to `\0` first.
 */
export function findMath(text: string): MathSpan[] {
  const spans: MathSpan[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\\") i++;
    else if (text[i] === "$") {
      const span = mathAt(text, i);
      if (span) {
        spans.push(span);
        i = span.to - 1;
      }
    }
  }
  return spans;
}

/** Code fences and inline code in Markdown, blanked to `\0` so no math is found in them. */
function blankCode(markdown: string) {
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
        return "\0".repeat(line.length);
      }
      if (open) {
        fence = open;
        return "\0".repeat(line.length);
      }
      return line.replace(/(`+)[^`]*?\1(?!`)/g, (code) => "\0".repeat(code.length));
    })
    .join("\n");
}

/**
 * A note as the Notebook should render it, so it shows the same math as the notes editor:
 * a dollar sign that starts no span there is escaped, so the lessons' renderer leaves it as text.
 */
export function noteForReading(note: string) {
  const scan = blankCode(note);
  const spans = findMath(scan);
  let out = "";
  let last = 0;
  let next = 0;
  for (let i = 0; i < note.length; i++) {
    if (next < spans.length && i === spans[next].from) {
      i = spans[next++].to - 1;
      continue;
    }
    if (scan[i] === "\\") i++;
    else if (scan[i] === "$") {
      out += note.slice(last, i) + "\\";
      last = i;
    }
  }
  return out + note.slice(last);
}
