"use client";
import { useEffect, useRef } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { Placeholder } from "@tiptap/extensions";
import { Selection } from "@tiptap/pm/state";
import { noteExtensions, parseNote, serializeNote } from "@/lib/notes";
import s from "./NotesEditor.module.css";

type Props = {
  value: string;
  ready: boolean;
  caretKey: string;
  labelledBy: string;
  placeholder: string;
  onChange: (note: string) => void;
};
// Where the caret was left in each chapter's note, for this visit even without session storage.
const carets = new Map<string, number>();

/** The chapter note, formatted as it is typed. It reads and writes Markdown, and saves only what the reader changed. */
export default function NotesEditor({
  value,
  ready,
  caretKey,
  labelledBy,
  placeholder,
  onChange,
}: Props) {
  const saved = useRef(value);
  const live = useRef({ ready, onChange, caretKey });
  useEffect(() => {
    live.current = { ready, onChange, caretKey };
  });
  function keepCaret(at: number) {
    const key = live.current.caretKey;
    carets.set(key, at);
    try {
      sessionStorage.setItem(key, String(at));
    } catch {
      /* kept for this visit only */
    }
  }
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      ...noteExtensions,
      Placeholder.configure({ placeholder, showOnlyWhenEditable: false }),
    ],
    content: parseNote(value),
    editable: ready,
    editorProps: {
      attributes: () => ({
        class: s.editor,
        role: "textbox",
        "aria-multiline": "true",
        "aria-labelledby": labelledBy,
        "aria-readonly": String(!live.current.ready),
      }),
    },
    onUpdate({ editor }) {
      const note = serializeNote(editor.getJSON());
      saved.current = note;
      live.current.onChange(note);
    },
    onSelectionUpdate({ editor }) {
      if (live.current.ready) keepCaret(editor.state.selection.head);
    },
  });
  // A note loaded or replaced elsewhere, such as from a backup, replaces what is shown.
  useEffect(() => {
    if (!editor || value === saved.current) return;
    saved.current = value;
    editor.commands.setContent(parseNote(value), { emitUpdate: false });
  }, [editor, value]);
  // Opening the notes returns the caret to where it was left, or to the end the first time.
  useEffect(() => {
    if (!editor || !ready) return;
    editor.setEditable(true, false);
    let at = carets.get(caretKey) ?? null;
    if (at === null) {
      try {
        const kept = sessionStorage.getItem(caretKey);
        if (kept !== null) at = Number(kept);
      } catch {
        /* start from the end */
      }
    }
    editor
      .chain()
      .command(({ tr }) => {
        const end = tr.doc.content.size;
        const pos = at === null || Number.isNaN(at) ? end : Math.max(0, Math.min(at, end));
        tr.setSelection(Selection.near(tr.doc.resolve(pos), pos === end ? -1 : 1));
        return true;
      })
      .focus(null, { scrollIntoView: true })
      .run();
  }, [editor, ready, caretKey]);
  return <EditorContent editor={editor} className={s.box} />;
}
