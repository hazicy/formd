import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown, markdownKeymap, markdownLanguage } from "@codemirror/lang-markdown";
import { syntaxTree } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { type Extension } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";

function findFencedCode(view: EditorView, pos: number) {
  let node: ReturnType<ReturnType<typeof syntaxTree>["resolveInner"]> | null = syntaxTree(
    view.state,
  ).resolveInner(pos, -1);
  while (node) {
    if (node.name === "FencedCode") return node;
    node = node.parent;
  }
  return null;
}

function exitCodeBlock(view: EditorView): boolean {
  const { state } = view;
  const { head, empty } = state.selection.main;
  if (!empty) return false;

  const fenced = findFencedCode(view, head);
  if (!fenced) return false;

  const firstLine = state.doc.lineAt(fenced.from);
  const lastLine = state.doc.lineAt(Math.max(fenced.from, fenced.to - 1));
  const hasClosingFence = lastLine.number > firstLine.number && /^\s*`{3,}\s*$/.test(lastLine.text);

  if (hasClosingFence) {
    if (lastLine.number < state.doc.lines) {
      const nextLine = state.doc.line(lastLine.number + 1);
      view.dispatch({ selection: { anchor: nextLine.from }, scrollIntoView: true });
    } else {
      view.dispatch({
        changes: { from: lastLine.to, insert: "\n" },
        selection: { anchor: lastLine.to + 1 },
        scrollIntoView: true,
        userEvent: "input",
      });
    }
    return true;
  }

  // Unclosed code block: close it and move cursor to a new line below
  const insert = "\n```\n";
  view.dispatch({
    changes: { from: lastLine.to, insert },
    selection: { anchor: lastLine.to + insert.length },
    scrollIntoView: true,
    userEvent: "input",
  });
  return true;
}

function handleCodeBlockEnter(view: EditorView): boolean {
  const { state } = view;
  const { head, empty } = state.selection.main;
  if (!empty) return false;

  const line = state.doc.lineAt(head);
  const fenceMatch = /^(\s*)(`{3,})([^\s`]*)\s*$/.exec(line.text);
  if (!fenceMatch || head !== line.to) return false;

  const fenced = findFencedCode(view, head);
  if (fenced) {
    const firstLine = state.doc.lineAt(fenced.from);
    const lastLine = state.doc.lineAt(Math.max(fenced.from, fenced.to - 1));
    // Already has a closing fence — let default Enter handle it
    if (lastLine.number > firstLine.number && /^\s*`{3,}\s*$/.test(lastLine.text)) {
      return false;
    }
  }

  const indent = fenceMatch[1];
  const ticks = fenceMatch[2];
  const isLastLine = line.number === state.doc.lines;
  const insert = isLastLine ? `\n${indent}\n${indent}${ticks}\n` : `\n${indent}\n${indent}${ticks}`;
  view.dispatch({
    changes: { from: head, insert },
    selection: { anchor: head + 1 + indent.length },
    scrollIntoView: true,
    userEvent: "input",
  });
  return true;
}

const trailingParagraphOnClick = EditorView.domEventHandlers({
  mousedown(event, view) {
    if (event.button !== 0 || view.state.readOnly) return false;
    const { state } = view;
    const docEnd = state.doc.length;
    const endCoords = view.coordsAtPos(docEnd);
    if (!endCoords || event.clientY <= endCoords.bottom + 8) return false;

    const lastLine = state.doc.lineAt(docEnd);
    if (lastLine.text.trim() === "") return false;

    const fenced = findFencedCode(view, docEnd);
    if (!fenced) return false;

    const firstLine = state.doc.lineAt(fenced.from);
    const hasClosingFence =
      lastLine.number > firstLine.number && /^\s*`{3,}\s*$/.test(lastLine.text);
    if (!hasClosingFence) return false;

    event.preventDefault();
    view.dispatch({
      changes: { from: docEnd, insert: "\n" },
      selection: { anchor: docEnd + 1 },
      scrollIntoView: true,
      userEvent: "input",
    });
    view.focus();
    return true;
  },
});

export const markdownSyntax: Extension = [
  markdown({ base: markdownLanguage, codeLanguages: languages }),
  history(),
  trailingParagraphOnClick,
  keymap.of([
    { key: "Enter", run: handleCodeBlockEnter },
    { key: "Mod-Enter", run: exitCodeBlock },
    ...markdownKeymap,
    ...defaultKeymap,
    ...historyKeymap,
  ]),
];
