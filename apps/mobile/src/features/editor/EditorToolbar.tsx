import {
  Bold,
  Code,
  Heading,
  Italic,
  Link,
  List,
  Quote,
  Strikethrough,
} from 'lucide-react-native';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, colors } from '../../components/ui';
import {
  toggleLinePrefix,
  wrapSelection,
  type TextEditResult,
  type TextSelection,
} from './commands';

export type EditTransform = (
  text: string,
  selection: TextSelection,
) => TextEditResult;

const ICON_SIZE = 16;

export function EditorToolbar({
  disabled,
  onCommand,
}: {
  disabled?: boolean;
  onCommand: (transform: EditTransform) => void;
}) {
  return (
    <View style={styles.bar}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="always"
        contentContainerStyle={styles.content}
      >
        <Button
          size="sm"
          disabled={disabled}
          accessibilityLabel="标题"
          icon={<Heading size={ICON_SIZE} color={colors.brand} strokeWidth={2} />}
          onPress={() => onCommand((t, s) => toggleLinePrefix(t, s, '# '))}
        />
        <Button
          size="sm"
          disabled={disabled}
          accessibilityLabel="粗体"
          icon={<Bold size={ICON_SIZE} color={colors.brand} strokeWidth={2} />}
          onPress={() => onCommand((t, s) => wrapSelection(t, s, '**', '**'))}
        />
        <Button
          size="sm"
          disabled={disabled}
          accessibilityLabel="斜体"
          icon={<Italic size={ICON_SIZE} color={colors.brand} strokeWidth={2} />}
          onPress={() => onCommand((t, s) => wrapSelection(t, s, '*', '*'))}
        />
        <Button
          size="sm"
          disabled={disabled}
          accessibilityLabel="删除线"
          icon={
            <Strikethrough
              size={ICON_SIZE}
              color={colors.brand}
              strokeWidth={2}
            />
          }
          onPress={() => onCommand((t, s) => wrapSelection(t, s, '~~', '~~'))}
        />
        <Button
          size="sm"
          disabled={disabled}
          accessibilityLabel="行内代码"
          icon={<Code size={ICON_SIZE} color={colors.brand} strokeWidth={2} />}
          onPress={() => onCommand((t, s) => wrapSelection(t, s, '`', '`', 'code'))}
        />
        <Button
          size="sm"
          disabled={disabled}
          accessibilityLabel="引用"
          icon={<Quote size={ICON_SIZE} color={colors.brand} strokeWidth={2} />}
          onPress={() => onCommand((t, s) => toggleLinePrefix(t, s, '> '))}
        />
        <Button
          size="sm"
          disabled={disabled}
          accessibilityLabel="列表"
          icon={<List size={ICON_SIZE} color={colors.brand} strokeWidth={2} />}
          onPress={() => onCommand((t, s) => toggleLinePrefix(t, s, '- '))}
        />
        <Button
          size="sm"
          disabled={disabled}
          accessibilityLabel="链接"
          icon={<Link size={ICON_SIZE} color={colors.brand} strokeWidth={2} />}
          onPress={() =>
            onCommand((t, s) =>
              wrapSelection(t, s, '[', '](https://example.com)', '链接'),
            )
          }
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    borderTopWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    gap: 6,
  },
});
