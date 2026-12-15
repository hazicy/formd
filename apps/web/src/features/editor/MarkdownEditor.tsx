import { Compartment, EditorState, Text } from "@codemirror/state";
import { EditorView, placeholder } from "@codemirror/view";
import { type DocumentSession } from "@formd/client";
import { resolveSelection, type RelativeSelection } from "@formd/shared";
import { forwardRef, useImperativeHandle, useLayoutEffect, useRef } from "react";
import { createCollab } from "./extensions/collab";
import { editorTheme } from "./extensions/editorTheme";
import { livePreview } from "./extensions/livePreview";
import { markdownSyntax } from "./extensions/markdownSyntax";
import styles from "./MarkdownEditor.module.css";

export interface MarkdownEditorHandle {
  focus(): void;
  locateComment(anchor: RelativeSelection): void;
}

const readOnlyConfig = new Compartment();

const editing = (readOnly: boolean) => [
  EditorState.readOnly.of(readOnly),
  EditorView.editable.of(!readOnly),
  EditorView.contentAttributes.of({
    role: "textbox",
    "aria-label": "Markdown 编辑器",
    "aria-multiline": "true",
    "aria-readonly": String(readOnly),
    spellcheck: "false",
    tabindex: "0",
  }),
];

export const MarkdownEditor = forwardRef<
  MarkdownEditorHandle,
  {
    session: DocumentSession;
    readOnly: boolean;
    onDocumentSizeChange: (size: { length: number; lines: number }) => void;
    onComment: (anchor: RelativeSelection) => void;
  }
>(function MarkdownEditor({ session, readOnly, onDocumentSizeChange, onComment }, ref) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      focus() {
        const view = editor.current;
        if (!view) return;
        view.dispatch({ selection: { anchor: 0 }, scrollIntoView: true });
        view.focus();
      },
      locateComment(anchor) {
        const view = editor.current;
        const selection = resolveSelection(session.text, anchor);
        if (!view || !selection) return;
        view.dispatch({ selection, scrollIntoView: true });
        view.focus();
      },
    }),
    [session],
  );

  useLayoutEffect(() => {
    const collab = createCollab({ session, onDocumentSizeChange, onComment });

    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: Text.of(session.text.toString().split("\n")),
        extensions: [
          readOnlyConfig.of(editing(true)),
          placeholder("开始写作，支持 Markdown 语法，选中文字可发起评论…"),
          markdownSyntax,
          livePreview,
          collab.extension,
          editorTheme,
        ],
      }),
    });

    editor.current = view;
    const unbindCollab = collab.bindView(view);

    return () => {
      unbindCollab();
      view.destroy();
      editor.current = null;
    };
  }, [session, onDocumentSizeChange, onComment]);

  useLayoutEffect(() => {
    editor.current?.dispatch({
      effects: readOnlyConfig.reconfigure(editing(readOnly)),
    });
  }, [session, readOnly]);

  return <div className={styles.editor} ref={host} />;
});
