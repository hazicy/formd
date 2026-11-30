import { ChevronUp } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar, colors, radius } from '../../../components/ui';

export function CommentPeekPill({
  author,
  body,
  badgeLabel,
  onPress,
}: {
  author: string;
  body: string;
  badgeLabel: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`展开评论：${author} ${body}`}
      onPress={onPress}
      style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
    >
      <Avatar name={author} size={24} />
      <Text style={styles.preview} numberOfLines={1}>
        <Text style={styles.author}>{author}：</Text>
        {body}
      </Text>
      <View style={styles.badge}>
        <Text style={styles.badgeText}>{badgeLabel}</Text>
        <ChevronUp size={13} color={colors.warning} strokeWidth={2.4} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginHorizontal: 12,
    marginBottom: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: '#EBD7B2',
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.09,
    shadowRadius: 12,
    elevation: 5,
  },
  pressed: {
    opacity: 0.78,
  },
  preview: {
    flex: 1,
    fontSize: 13.5,
    color: colors.textBody,
  },
  author: {
    fontWeight: '600',
    color: colors.text,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.warningBg,
  },
  badgeText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.warning,
  },
});
