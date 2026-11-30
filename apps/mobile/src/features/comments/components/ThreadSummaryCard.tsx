import type { CommentExcerpt, CommentThread } from '@formd/client';
import { CheckCircle2, ChevronRight, RotateCcw } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar, AvatarStack, colors, radius } from '../../../components/ui';
import { formatRelativeTime } from '../format';
import type { ReactionSummary } from '../types';
import { MentionText } from './MentionText';
import { QuoteBanner } from './QuoteBanner';
import { ReactionPills } from './ReactionPills';

export function ThreadSummaryCard({
  thread,
  excerpt,
  isActive,
  editable,
  rootReactions,
  onOpenDetail,
  onLocate,
  onToggleResolved,
  onToggleRootReaction,
}: {
  thread: CommentThread;
  excerpt: CommentExcerpt;
  isActive: boolean;
  editable: boolean;
  rootReactions: readonly ReactionSummary[];
  onOpenDetail: () => void;
  onLocate: () => void;
  onToggleResolved: () => void;
  onToggleRootReaction: (emoji: string) => void;
}) {
  const root = thread.messages[0];
  const replies = thread.messages.slice(1);
  const latest = thread.messages.at(-1) ?? root;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`查看 ${root.author} 的讨论`}
      onPress={onOpenDetail}
      style={({ pressed }) => [
        styles.card,
        isActive && styles.cardActive,
        thread.resolved && styles.cardResolved,
        pressed && styles.cardPressed,
      ]}
    >
      <View style={styles.top}>
        <View style={styles.quoteFlex}>
          <QuoteBanner
            excerpt={excerpt}
            compact
            onPress={excerpt.state === 'live' ? onLocate : undefined}
          />
        </View>

        {editable && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              thread.resolved ? '重新打开评论' : '标记为已解决'
            }
            hitSlop={8}
            onPress={onToggleResolved}
            style={({ pressed }) => [
              styles.resolveBtn,
              pressed && styles.pressedSurface,
            ]}
          >
            {thread.resolved ? (
              <RotateCcw size={15} color={colors.brandMuted} strokeWidth={2} />
            ) : (
              <CheckCircle2 size={17} color={colors.success} strokeWidth={2} />
            )}
          </Pressable>
        )}
      </View>

      <View style={styles.rootRow}>
        <Avatar name={root.author} size={26} />
        <View style={styles.rootMain}>
          <View style={styles.rootMeta}>
            <Text style={styles.rootAuthor} numberOfLines={1}>
              {root.author}
            </Text>
            <Text style={styles.rootTime}>
              {formatRelativeTime(root.createdAt)}
            </Text>
          </View>
          <MentionText text={root.body} numberOfLines={3} />
          <ReactionPills
            editable={editable}
            reactions={rootReactions}
            onToggle={onToggleRootReaction}
          />
        </View>
      </View>

      <View style={styles.footer}>
        {replies.length > 0 ? (
          <View style={styles.replySummary}>
            <AvatarStack names={replies.map((r) => r.author)} size={18} />
            <Text style={styles.replySummaryText}>
              {replies.length} 条回复 · {formatRelativeTime(latest.createdAt)}
            </Text>
          </View>
        ) : (
          <Text style={styles.replyHint}>
            {thread.resolved ? '查看详情' : '点击回复…'}
          </Text>
        )}
        <ChevronRight size={15} color={colors.textFooter} strokeWidth={2} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    gap: 10,
  },
  cardActive: {
    borderColor: colors.star,
    borderWidth: 1.5,
  },
  cardResolved: {
    opacity: 0.78,
  },
  cardPressed: {
    backgroundColor: colors.surface,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  quoteFlex: {
    flex: 1,
  },
  resolveBtn: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressedSurface: {
    backgroundColor: colors.surfaceStrong,
  },
  rootRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
  },
  rootMain: {
    flex: 1,
    gap: 3,
  },
  rootMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rootAuthor: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    flexShrink: 1,
  },
  rootTime: {
    fontSize: 11.5,
    color: colors.textFooter,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
  },
  replySummary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  replySummaryText: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textMuted,
  },
  replyHint: {
    fontSize: 12,
    color: colors.textFooter,
  },
});
