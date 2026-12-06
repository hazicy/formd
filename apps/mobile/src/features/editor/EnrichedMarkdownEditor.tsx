import { useMemo, type RefObject } from "react";
import { StyleSheet } from "react-native";
import {
  EnrichedMarkdownTextInput,
  type ContextMenuItem,
  type EnrichedMarkdownTextInputInstance,
  type FormatMenuConfig,
  type HighlightRange,
  type InputSelectionMenuConfig,
  type StyleState,
} from "react-native-enriched-markdown";
import { colors } from "../../components/ui";
import type { TextRange } from "./markdownOffsetMap";
import { enrichedMarkdownTheme } from "./markdownTheme";

const SELECTION_MENU_CONFIG: InputSelectionMenuConfig = {
  format: { enabled: true, label: "格式" },
  copyAsMarkdown: { enabled: true, label: "复制为 Markdown" },
};

const FORMAT_MENU_CONFIG: FormatMenuConfig = {
  bold: { enabled: true, label: "粗体" },
  italic: { enabled: true, label: "斜体" },
  underline: { enabled: true, label: "下划线" },
  strikethrough: { enabled: true, label: "删除线" },
  spoiler: { enabled: true, label: "剧透" },
  link: { enabled: true, label: "链接" },
};

export function EnrichedMarkdownEditor({
  editorRef,
  defaultValue,
  editable,
  highlights,
  onChangeMarkdown,
  onChangeText,
  onChangeSelection,
  onChangeState,
  onCommentSelection,
}: {
  editorRef: RefObject<EnrichedMarkdownTextInputInstance | null>;
  defaultValue?: string;
  editable: boolean;
  highlights?: readonly HighlightRange[];
  onChangeMarkdown: (markdown: string) => void;
  onChangeText: (text: string) => void;
  onChangeSelection: (selection: TextRange) => void;
  onChangeState: (state: StyleState) => void;
  onCommentSelection?: (selection: TextRange, selectedText: string) => void;
}) {
  const contextMenuItems = useMemo<ContextMenuItem[] | undefined>(() => {
    if (!editable || !onCommentSelection) return undefined;

    return [
      {
        text: "评论",
        onPress: ({ text, selection }) => {
          onCommentSelection(selection, text);
        },
      },
    ];
  }, [editable, onCommentSelection]);

  return (
    <EnrichedMarkdownTextInput
      ref={editorRef}
      multiline
      scrollEnabled={false}
      markdownShortcuts
      style={styles.input}
      markdownStyle={enrichedMarkdownTheme}
      accessibilityLabel="Markdown 编辑器"
      defaultValue={defaultValue}
      editable={editable}
      cursorColor={colors.brand}
      selectionColor="#E8D8BE"
      autoCapitalize="sentences"
      placeholder="从这里开始写作…"
      placeholderTextColor={colors.textFooter}
      selectionMenuConfig={SELECTION_MENU_CONFIG}
      formatMenuConfig={FORMAT_MENU_CONFIG}
      contextMenuItems={contextMenuItems}
      highlights={highlights}
      onChangeMarkdown={onChangeMarkdown}
      onChangeText={onChangeText}
      onChangeSelection={onChangeSelection}
      onChangeState={onChangeState}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 72,
    fontSize: 16,
    lineHeight: 27,
    color: colors.textBody,
    minHeight: 420,
  },
});
