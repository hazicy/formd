import {
  Bold,
  Code,
  Heading,
  Italic,
  Link,
  List,
  MessageSquarePlus,
  Quote,
  Strikethrough,
} from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, colors, radius } from '../../components/ui';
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

const ICON_SIZE = 17;

export function EditorToolbar({
  disabled,
  hasSelection = false,
  charCount,
  onComment,
  onCommand,
}: {
  disabled?: boolean;
  hasSelection?: boolean;
  charCount: number;
  onComment?: () => void;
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
        {onComment &&
          (hasSelection ? (
            <Pressable
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel="评论所选内容"
              onPress={onComment}
              style={({ pressed }) => [
                styles.commentPill,
                disabled && styles.commentPillDisabled,
                pressed && styles.commentPillPressed,
              ]}
            >
              <MessageSquarePlus
                size={15}
                color={colors.warning}
                strokeWidth={2.2}
              />
              <Text style={styles.commentPillText}>评论</Text>
            </Pressable>
          ) : (
            <Button
              size="sm"
              disabled={disabled}
              accessibilityLabel="添加评论"
              icon={
                <MessageSquarePlus
                  size={ICON_SIZE}
                  color={colors.brandMuted}
                  strokeWidth={2}
                />
              }
              onPress={onComment}
            />
          ))}
        <Button
          size="sm"
          disabled={disabled}
          accessibilityLabel="标题"
          icon={
            <Heading size={ICON_SIZE} color={colors.brandMuted} strokeWidth={2} />
          }
          onPress={() => onCommand((t, s) => toggleLinePrefix(t, s, '# '))}
        />
        <Button
          size="sm"
          disabled={disabled}
          accessibilityLabel="粗体"
          icon={
            <Bold size={ICON_SIZE} color={colors.brandMuted} strokeWidth={2} />
          }
          onPress={() => onCommand((t, s) => wrapSelection(t, s, '**', '**'))}
        />
        <Button
          size="sm"
          disabled={disabled}
          accessibilityLabel="斜体"
          icon={
            <Italic size={ICON_SIZE} color={colors.brandMuted} strokeWidth={2} />
          }
          onPress={() => onCommand((t, s) => wrapSelection(t, s, '*', '*'))}
        />
        <Button
          size="sm"
          disabled={disabled}
          accessibilityLabel="删除线"
          icon={
            <Strikethrough
              size={ICON_SIZE}
              color={colors.brandMuted}
              strokeWidth={2}
            />
          }
          onPress={() => onCommand((t, s) => wrapSelection(t, s, '~~', '~~'))}
        />
        <Button
          size="sm"
          disabled={disabled}
          accessibilityLabel="行内代码"
          icon={
            <Code size={ICON_SIZE} color={colors.brandMuted} strokeWidth={2} />
          }
          onPress={() => onCommand((t, s) => wrapSelection(t, s, '`', '`', 'code'))}
        />
        <Button
          size="sm"
          disabled={disabled}
          accessibilityLabel="引用"
          icon={
            <Quote size={ICON_SIZE} color={colors.brandMuted} strokeWidth={2} />
          }
          onPress={() => onCommand((t, s) => toggleLinePrefix(t, s, '> '))}
        />
        <Button
          size="sm"
          disabled={disabled}
          accessibilityLabel="列表"
          icon={
            <List size={ICON_SIZE} color={colors.brandMuted} strokeWidth={2} />
          }
          onPress={() => onCommand((t, s) => toggleLinePrefix(t, s, '- '))}
        />
        <Button
          size="sm"
          disabled={disabled}
          accessibilityLabel="链接"
          icon={
            <Link size={ICON_SIZE} color={colors.brandMuted} strokeWidth={2} />
          }
          onPress={() =>
            onCommand((t, s) =>
              wrapSelection(t, s, '[', '](https://example.com)', '链接'),
            )
          }
        />
      </ScrollView>
      <View style={styles.counter}>
        <Text style={styles.counterText}>{charCount} 字</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    paddingRight: 12,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 4,
  },
  counter: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    marginLeft: 6,
  },
  counterText: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textMeta,
  },
  commentPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.warningBg,
    borderWidth: 1,
    borderColor: '#EBD7B2',
    marginRight: 4,
  },
  commentPillDisabled: {
    opacity: 0.45,
  },
  commentPillPressed: {
    opacity: 0.78,
  },
  commentPillText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.warning,
  },
});
