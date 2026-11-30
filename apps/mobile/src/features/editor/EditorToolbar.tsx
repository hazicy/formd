import {
  Bold,
  Heading,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link,
  List,
  ListOrdered,
  MessageSquarePlus,
  Strikethrough,
  Underline,
} from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { StyleState } from 'react-native-enriched-markdown';
import { Button, colors, radius } from '../../components/ui';

const ICON_SIZE = 17;

function HeadingIcon({
  active,
  level,
}: {
  active: boolean;
  level: number;
}) {
  const color = active ? colors.brand : colors.brandMuted;
  if (!active) return <Heading size={ICON_SIZE} color={color} strokeWidth={2} />;
  if (level === 1) return <Heading1 size={ICON_SIZE} color={color} strokeWidth={2.2} />;
  if (level === 2) return <Heading2 size={ICON_SIZE} color={color} strokeWidth={2.2} />;
  return <Heading3 size={ICON_SIZE} color={color} strokeWidth={2.2} />;
}

export function EditorToolbar({
  disabled,
  hasSelection = false,
  charCount,
  styleState,
  onComment,
  onToggleHeading,
  onToggleBold,
  onToggleItalic,
  onToggleUnderline,
  onToggleStrikethrough,
  onToggleUnorderedList,
  onToggleOrderedList,
  onToggleLink,
}: {
  disabled?: boolean;
  hasSelection?: boolean;
  charCount: number;
  styleState: StyleState;
  onComment?: () => void;
  onToggleHeading: () => void;
  onToggleBold: () => void;
  onToggleItalic: () => void;
  onToggleUnderline: () => void;
  onToggleStrikethrough: () => void;
  onToggleUnorderedList: () => void;
  onToggleOrderedList: () => void;
  onToggleLink: () => void;
}) {
  const iconColor = (active: boolean) =>
    active ? colors.brand : colors.brandMuted;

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
          variant={styleState.heading.isActive ? 'subtle' : 'ghost'}
          disabled={disabled}
          accessibilityLabel="标题"
          accessibilityState={{ selected: styleState.heading.isActive }}
          icon={
            <HeadingIcon
              active={styleState.heading.isActive}
              level={styleState.heading.level}
            />
          }
          onPress={onToggleHeading}
        />
        <Button
          size="sm"
          variant={styleState.bold.isActive ? 'subtle' : 'ghost'}
          disabled={disabled}
          accessibilityLabel="粗体"
          accessibilityState={{ selected: styleState.bold.isActive }}
          icon={
            <Bold
              size={ICON_SIZE}
              color={iconColor(styleState.bold.isActive)}
              strokeWidth={styleState.bold.isActive ? 2.4 : 2}
            />
          }
          onPress={onToggleBold}
        />
        <Button
          size="sm"
          variant={styleState.italic.isActive ? 'subtle' : 'ghost'}
          disabled={disabled}
          accessibilityLabel="斜体"
          accessibilityState={{ selected: styleState.italic.isActive }}
          icon={
            <Italic
              size={ICON_SIZE}
              color={iconColor(styleState.italic.isActive)}
              strokeWidth={styleState.italic.isActive ? 2.4 : 2}
            />
          }
          onPress={onToggleItalic}
        />
        <Button
          size="sm"
          variant={styleState.underline.isActive ? 'subtle' : 'ghost'}
          disabled={disabled}
          accessibilityLabel="下划线"
          accessibilityState={{ selected: styleState.underline.isActive }}
          icon={
            <Underline
              size={ICON_SIZE}
              color={iconColor(styleState.underline.isActive)}
              strokeWidth={styleState.underline.isActive ? 2.4 : 2}
            />
          }
          onPress={onToggleUnderline}
        />
        <Button
          size="sm"
          variant={styleState.strikethrough.isActive ? 'subtle' : 'ghost'}
          disabled={disabled}
          accessibilityLabel="删除线"
          accessibilityState={{ selected: styleState.strikethrough.isActive }}
          icon={
            <Strikethrough
              size={ICON_SIZE}
              color={iconColor(styleState.strikethrough.isActive)}
              strokeWidth={styleState.strikethrough.isActive ? 2.4 : 2}
            />
          }
          onPress={onToggleStrikethrough}
        />
        <Button
          size="sm"
          variant={styleState.unorderedList.isActive ? 'subtle' : 'ghost'}
          disabled={disabled}
          accessibilityLabel="无序列表"
          accessibilityState={{ selected: styleState.unorderedList.isActive }}
          icon={
            <List
              size={ICON_SIZE}
              color={iconColor(styleState.unorderedList.isActive)}
              strokeWidth={styleState.unorderedList.isActive ? 2.4 : 2}
            />
          }
          onPress={onToggleUnorderedList}
        />
        <Button
          size="sm"
          variant={styleState.orderedList.isActive ? 'subtle' : 'ghost'}
          disabled={disabled}
          accessibilityLabel="有序列表"
          accessibilityState={{ selected: styleState.orderedList.isActive }}
          icon={
            <ListOrdered
              size={ICON_SIZE}
              color={iconColor(styleState.orderedList.isActive)}
              strokeWidth={styleState.orderedList.isActive ? 2.4 : 2}
            />
          }
          onPress={onToggleOrderedList}
        />
        <Button
          size="sm"
          variant={styleState.link.isActive ? 'subtle' : 'ghost'}
          disabled={disabled}
          accessibilityLabel="链接"
          accessibilityState={{ selected: styleState.link.isActive }}
          icon={
            <Link
              size={ICON_SIZE}
              color={iconColor(styleState.link.isActive)}
              strokeWidth={styleState.link.isActive ? 2.4 : 2}
            />
          }
          onPress={onToggleLink}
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
