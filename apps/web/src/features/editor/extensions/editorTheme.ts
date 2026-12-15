import { defaultHighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";

const baseTheme = EditorView.theme({
  "&": {
    height: "100%",
    color: "var(--color-text)",
    backgroundColor: "var(--color-surface)",
  },
  "&.cm-focused": {
    outline: "none",
  },
  ".cm-placeholder": {
    color: "var(--color-meta)",
    opacity: "0.72",
  },
  ".cm-scroller": {
    fontFamily: "var(--font-sans)",
    fontSize: "15px",
    lineHeight: "1.75",
  },
  ".cm-content": {
    caretColor: "var(--color-text)",
  },
});

export const editorTheme: Extension = [
  baseTheme,
  syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
  EditorView.lineWrapping,
];
