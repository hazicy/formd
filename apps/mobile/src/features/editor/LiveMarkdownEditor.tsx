import { MarkdownTextInput } from '@expensify/react-native-live-markdown';
import { StyleSheet } from 'react-native';
import { colors } from '../../components/ui';
import type { TextSelection } from './commands';
import { markdownTheme } from './markdownTheme';
import { parseMarkdown } from './parser';

export function LiveMarkdownEditor({
  value,
  editable,
  selection,
  onChangeText,
  onSelectionChange,
}: {
  value: string;
  editable: boolean;
  selection?: TextSelection;
  onChangeText: (next: string) => void;
  onSelectionChange: (next: TextSelection) => void;
}) {
  return (
    <MarkdownTextInput
      multiline
      textAlignVertical="top"
      style={styles.input}
      markdownStyle={markdownTheme}
      parser={parseMarkdown}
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
