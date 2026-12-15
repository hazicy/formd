import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { syntaxTree } from "@codemirror/language";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import { StateField, type EditorState, type Extension, type Range } from "@codemirror/state";

const marks: Record<string, string> = {
  StrongEmphasis: "strong",
  Emphasis: "emphasis",
  Strikethrough: "strike",
  InlineCode: "inline-code",
  Link: "link",
  Autolink: "link",
};

function isActive(state: EditorState, from: number, to: number) {
  return (
    !state.readOnly &&
    state.selection.ranges.some(
      (range) => from <= state.doc.lineAt(range.to).to && to >= state.doc.lineAt(range.from).from,
    )
  );
}

class BulletWidget extends WidgetType {
  eq() {
    return true;
  }

  toDOM(view: EditorView) {
    const span = view.dom.ownerDocument.createElement("span");
    span.className = "md-bullet";
    span.textContent = "•";
    span.setAttribute("aria-hidden", "true");

    return span;
  }
}

class TaskCheckboxWidget extends WidgetType {
  readonly checked: boolean;
  readonly pos: number;

  constructor(checked: boolean, pos: number) {
    super();
    this.checked = checked;
    this.pos = pos;
  }

  eq(other: TaskCheckboxWidget) {
    return this.checked === other.checked && this.pos === other.pos;
  }

  toDOM(view: EditorView) {
    const button = view.dom.ownerDocument.createElement("button");
    button.type = "button";
    button.className = "md-task-checkbox";
    button.setAttribute("role", "checkbox");
    button.setAttribute("aria-checked", String(this.checked));
    button.setAttribute("aria-label", this.checked ? "取消完成" : "标记为已完成");
    button.textContent = this.checked ? "✓" : "";
    button.addEventListener("mousedown", (event) => {
      event.preventDefault();
      if (view.state.readOnly) return;
      view.dispatch({
        changes: {
          from: this.pos,
          to: this.pos + 3,
          insert: this.checked ? "[ ]" : "[x]",
        },
        userEvent: "input",
      });
    });

    return button;
  }
}

class CodeHeaderWidget extends WidgetType {
  readonly lang: string;
  readonly code: string;

  constructor(lang: string, code: string) {
    super();
    this.lang = lang;
    this.code = code;
  }

  eq(other: CodeHeaderWidget) {
    return this.lang === other.lang && this.code === other.code;
  }

  toDOM(view: EditorView) {
    const doc = view.dom.ownerDocument;
    const bar = doc.createElement("span");
    bar.className = "md-code-header";

    const label = doc.createElement("span");
    label.className = "md-code-lang";
    label.textContent = this.lang || "text";
    bar.appendChild(label);

    const copyBtn = doc.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "md-code-copy";
    copyBtn.textContent = "复制";
    copyBtn.addEventListener("mousedown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      void navigator.clipboard?.writeText(this.code).then(() => {
        copyBtn.textContent = "已复制";
        window.setTimeout(() => {
          copyBtn.textContent = "复制";
        }, 1400);
      });
    });
    bar.appendChild(copyBtn);

    return bar;
  }
}

class RenderedMarkdown extends WidgetType {
  readonly source: string;
  readonly block: boolean;

  constructor(source: string, block = false) {
    super();
    this.source = source;
    this.block = block;
  }

  eq(other: RenderedMarkdown) {
    return this.source === other.source && this.block === other.block;
  }

  toDOM(view: EditorView) {
    const element: HTMLElement = view.dom.ownerDocument.createElement(this.block ? "div" : "span");
    element.className = this.block ? "md-rendered-table" : "md-rendered-inline";
    const markup = renderToStaticMarkup(
      createElement(
        ReactMarkdown,
        {
          remarkPlugins: [remarkGfm],
          skipHtml: true,
        },
        this.source,
      ),
    );
    const template = view.dom.ownerDocument.createElement("template");
    template.innerHTML = markup;
    const paragraph = template.content.querySelector("p");
    element.append(...(this.block ? template.content.childNodes : (paragraph?.childNodes ?? [])));

    const edit = (event: MouseEvent) => {
      if (event.button !== 0 || view.state.readOnly) return;
      event.preventDefault();
      view.dispatch({
        selection: { anchor: view.posAtDOM(element) },
        scrollIntoView: true,
      });
      view.focus();
    };

    element.addEventListener("mousedown", edit);

    if (!this.block) {
      for (const image of element.querySelectorAll("img")) {
        image.loading = "lazy";
        image.addEventListener("load", () => view.requestMeasure());
      }
    }

    return element;
  }
}

function renderTables(state: EditorState): DecorationSet {
  const ranges: Range<Decoration>[] = [];
  syntaxTree(state).iterate({
    enter({ name, from, to }) {
      if (name !== "Table") return;

      if (!isActive(state, from, to)) {
        ranges.push(
          Decoration.replace({
            block: true,
            widget: new RenderedMarkdown(state.sliceDoc(from, to), true),
          }).range(from, to),
        );
      }

      return false;
    },
  });

  return Decoration.set(ranges, true);
}

const tables = StateField.define<DecorationSet>({
  create: renderTables,
  update(value, transaction) {
    return transaction.docChanged ||
      transaction.selection ||
      transaction.startState.readOnly !== transaction.state.readOnly ||
      syntaxTree(transaction.startState) !== syntaxTree(transaction.state)
      ? renderTables(transaction.state)
      : value;
  },
  provide: (field) => EditorView.decorations.from(field),
});

function decorate(view: EditorView): DecorationSet {
  const { state } = view;
  const ranges: Range<Decoration>[] = [];
  const tree = syntaxTree(state);
  const processed = new Set<number>();

  for (const visible of view.visibleRanges) {
    tree.iterate({
      ...visible,
      enter(node) {
        const { from, to, name } = node;
        const heading = /^(?:ATX|Setext)Heading([1-6])$/.exec(name);

        if (heading && !processed.has(from)) {
          processed.add(from);
          ranges.push(
            Decoration.line({
              class: "md-heading md-heading-" + heading[1],
              attributes: { role: "heading", "aria-level": heading[1] },
            }).range(state.doc.lineAt(from).from),
          );
        }

        if (marks[name])
          ranges.push(Decoration.mark({ class: "md-" + marks[name] }).range(from, to));
        if (name === "QuoteMark")
          ranges.push(Decoration.mark({ class: "md-marker" }).range(from, to));

        if (name === "TaskMarker") {
          const text = state.sliceDoc(from, to);
          const checked = text === "[x]" || text === "[X]";
          ranges.push(
            Decoration.replace({ widget: new TaskCheckboxWidget(checked, from) }).range(from, to),
          );
          if (checked) {
            const line = state.doc.lineAt(from);
            if (to < line.to) {
              ranges.push(Decoration.mark({ class: "md-task-done" }).range(to, line.to));
            }
          }
        }

        if (name === "ListMark") {
          const lineText = state.doc.lineAt(from).text;
          const isTaskLine = /^\s*[-*+]\s+\[[ xX]\]/.test(lineText);
          const text = state.sliceDoc(from, to);
          const isBullet = text === "-" || text === "*" || text === "+";
          if (isTaskLine && !isActive(state, from, to)) {
            ranges.push(Decoration.replace({}).range(from, Math.min(to + 1, state.doc.length)));
          } else if (isBullet && !isActive(state, from, to)) {
            ranges.push(Decoration.replace({ widget: new BulletWidget() }).range(from, to));
          } else {
            ranges.push(Decoration.mark({ class: "md-marker" }).range(from, to));
          }
        }

        if (name === "Blockquote" || name === "FencedCode" || name === "CodeBlock") {
          const isQuote = name === "Blockquote";
          const firstLineObj = state.doc.lineAt(from);
          const lastLineObj = state.doc.lineAt(Math.max(from, to - 1));
          const firstLine = firstLineObj.number;
          const lastLine = lastLineObj.number;
          const hasClosingFence =
            name === "FencedCode" &&
            lastLine > firstLine &&
            /^\s*`{3,}\s*$/.test(lastLineObj.text);

          // Unclosed fenced code block: stay honest as plain source until closed
          if (name === "FencedCode" && !hasClosingFence) return;

          const showCodeHeader =
            name === "FencedCode" && !isActive(state, firstLineObj.from, firstLineObj.to);
          const hideClosingFence =
            hasClosingFence && !isActive(state, lastLineObj.from, lastLineObj.to);

          if (showCodeHeader) {
            const langMatch = /^\s*`{3,}\s*([^\s`]*)/.exec(firstLineObj.text);
            const lang = langMatch?.[1] ?? "";
            const codeStart = Math.min(firstLineObj.to + 1, to);
            const codeEnd =
              lastLine > firstLine && /^\s*`{3,}\s*$/.test(lastLineObj.text)
                ? Math.max(codeStart, lastLineObj.from - 1)
                : to;
            const codeBody = state.sliceDoc(codeStart, codeEnd);
            ranges.push(
              Decoration.replace({
                widget: new CodeHeaderWidget(lang, codeBody),
              }).range(firstLineObj.from, firstLineObj.to),
            );
          }

          if (hideClosingFence) {
            ranges.push(Decoration.replace({}).range(lastLineObj.from, lastLineObj.to));
          }

          for (
            let line = state.doc.lineAt(Math.max(from, visible.from));
            line.from < to && line.from <= visible.to;
            line = state.doc.line(line.number + 1)
          ) {
            const className = isQuote
              ? "md-quote"
              : [
                  "md-code-block",
                  line.number === firstLine ? "md-code-first" : "",
                  line.number === firstLine && showCodeHeader ? "md-code-header-line" : "",
                  line.number === lastLine ? "md-code-last" : "",
                  line.number === lastLine && hideClosingFence ? "md-code-fence-hidden" : "",
                ]
                  .filter(Boolean)
                  .join(" ");
            ranges.push(Decoration.line({ class: className }).range(line.from));
            if (line.number === state.doc.lines) break;
          }
        }

        if (isActive(state, from, to)) return;

        if (name === "Image" && node.node.getChild("URL") && to <= state.doc.lineAt(from).to) {
          ranges.push(
            Decoration.replace({
              widget: new RenderedMarkdown(state.sliceDoc(from, to)),
            }).range(from, to),
          );

          return false;
        }

        if (/^(HeaderMark|EmphasisMark|StrikethroughMark|CodeMark)$/.test(name)) {
          const line = state.doc.lineAt(from);

          if (to <= line.to && (name !== "CodeMark" || node.matchContext(["InlineCode"]))) {
            const end =
              name === "HeaderMark" && /^\s*$/.test(state.sliceDoc(line.from, from))
                ? to + (state.sliceDoc(to, to + 1) === " " ? 1 : 0)
                : to;
            ranges.push(Decoration.replace({}).range(from, end));
          }
        }

        if (name === "Link" && state.doc.lineAt(from).to >= to) {
          const source = state.sliceDoc(from, to);
          const labelEnd = source.lastIndexOf("](");

          if (labelEnd > 0 && source.endsWith(")")) {
            ranges.push(Decoration.replace({}).range(from, from + 1));
            ranges.push(Decoration.replace({}).range(from + labelEnd, to));
          }
        }
      },
    });
  }

  return Decoration.set(ranges, true);
}

const inlinePreview = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = decorate(view);
    }

    update(update: ViewUpdate) {
      if (
        update.docChanged ||
        update.selectionSet ||
        update.startState.readOnly !== update.state.readOnly ||
        update.viewportChanged ||
        syntaxTree(update.startState) !== syntaxTree(update.state)
      )
        this.decorations = decorate(update.view);
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

export const livePreview: Extension = [tables, inlinePreview];
