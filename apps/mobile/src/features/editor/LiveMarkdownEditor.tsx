import {
  MarkdownTextInput,
  type MarkdownRange,
} from '@expensify/react-native-live-markdown';
import type { CommentHighlightTier } from '@formd/client';
import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { colors } from '../../components/ui';
import type { TextSelection } from './commands';
import { markdownTheme } from './markdownTheme';
import { parseMarkdown } from './parser';

export interface EditorHighlightRange {
  start: number;
  length: number;
  tier: CommentHighlightTier;
}

export function LiveMarkdownEditor({
  value,
  editable,
  selection,
  commentHighlights = [],
  onChangeText,
  onSelectionChange,
}: {
  value: string;
  editable: boolean;
  selection?: TextSelection;
  commentHighlights?: readonly EditorHighlightRange[];
  onChangeText: (next: string) => void;
  onSelectionChange: (next: TextSelection) => void;
}) {
  // Serialize highlights into a stable key so the worklet is only re-registered
  // when comment ranges or active highlight tier actually change.
  const highlightKey = commentHighlights
    .map((item) => `${item.start}:${item.length}:${item.tier}`)
    .join('|');

  const parser = useMemo(() => {
    if (!highlightKey) return parseMarkdown;

    const captured = commentHighlights.map((item) => ({
      start: item.start,
      length: item.length,
      type: (item.tier === 'active'
        ? 'comment-active'
        : item.tier === 'overlap'
          ? 'comment-overlap'
          : 'comment') as MarkdownRange['type'],
    }));

    return (input: string): MarkdownRange[] => {
      'worklet';
      const ranges = parseMarkdown(input);
      const len = input.length;
      for (let i = 0; i < captured.length; i += 1) {
        const seg = captured[i];
        if (seg.start >= len) continue;
        const clampedLength = Math.min(seg.length, len - seg.start);
        if (clampedLength > 0) {
          ranges.push({
            type: seg.type,
            start: seg.start,
            length: clampedLength,
          });
        }
      }
      return ranges;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightKey]);

  return (
    <MarkdownTextInput
      multiline
      textAlignVertical="top"
      style={styles.input}
      markdownStyle={markdownTheme}
      parser={parser}
      accessibilityLabel="Markdown 编辑器"
      value={value}
      selection={selection}
      editable={editable}
      onChangeText={onChangeText}
      onSelectionChange={(event) => {
        onSelectionChange(event.nativeEvent.selection);
      }}
      autoCapitalize="none"
      autoCorrect={false}
      placeholder="从这里开始写作…"
      placeholderTextColor={colors.textFooter}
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
