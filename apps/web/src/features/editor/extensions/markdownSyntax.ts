import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown, markdownKeymap, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { type Extension } from "@codemirror/state";
import { keymap } from "@codemirror/view";

export const markdownSyntax: Extension = [
  markdown({ base: markdownLanguage, codeLanguages: languages }),
  history(),
  keymap.of([...markdownKeymap, ...defaultKeymap, ...historyKeymap]),
];
