import { MessageSquare, MessageSquarePlus } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AvatarStack, colors, radius } from '../../../components/ui';

export function DiscussionFooter({
  unresolvedCount,
  totalCount,
  recentAuthors,
  editable,
  onOpenComments,
  onNewComment,
}: {
  unresolvedCount: number;
  totalCount: number;
  recentAuthors: readonly string[];
  editable: boolean;
  onOpenComments: () => void;
  onNewComment: () => void;
}) {
  const label =
    unresolvedCount > 0
      ? `${unresolvedCount} 条未解决讨论`
      : totalCount > 0
        ? `全部 ${totalCount} 条讨论已解决`
        : '文档讨论 · 暂无评论';

  return (
    <View style={styles.footer}>
      <Pressable
        onPress={onOpenComments}
        style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      >
        {recentAuthors.length > 0 ? (
          <AvatarStack names={recentAuthors} size={20} />
        ) : (
          <MessageSquare
            size={15}
            color={colors.brandMuted}
            strokeWidth={1.9}
          />
        )}
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
      </Pressable>

      {editable && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="添加全文评论"
          onPress={onNewComment}
          style={({ pressed }) => [styles.addBtn, pressed && styles.pressed]}
        >
          <MessageSquarePlus size={15} color={colors.brand} strokeWidth={2} />
          <Text style={styles.addText}>写评论</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 20,
    marginTop: 8,
    marginBottom: 36,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
  },
  card: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pressed: {
    backgroundColor: colors.surface,
  },
  label: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.textMuted,
    flexShrink: 1,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  addText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.brand,
  },
});
