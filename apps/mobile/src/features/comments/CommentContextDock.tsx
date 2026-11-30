import type { CommentExcerpt, CommentThread } from '@formd/client';
import type { PresenceUser } from '@formd/shared';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  X,
} from 'lucide-react-native';
import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import {
  Alert,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { colors, radius } from '../../components/ui';
import { CommentComposer } from './components/CommentComposer';
import { CommentPeekPill } from './components/CommentPeekPill';
import { QuoteBanner } from './components/QuoteBanner';
import { ThreadMessageList } from './components/ThreadMessageList';
import type { CommentMessageHandlers } from './types';

export function CommentContextDock({
  thread,
  openThreads,
  hitThreadsCount = 0,
  expanded,
  editable,
  user,
  mentionCandidates,
  getExcerpt,
  getReactions,
  onToggleExpanded,
  onDismiss,
  onSelectThread,
  onLocateThread,
  onOpenThreadDetail,
  onReply,
  onResolve,
  onEditMessage,
  onDeleteMessage,
  onToggleReaction,
}: {
  thread: CommentThread | null;
  openThreads: readonly CommentThread[];
  hitThreadsCount?: number;
  expanded: boolean;
  editable: boolean;
  user?: PresenceUser;
  mentionCandidates: readonly string[];
  getExcerpt: (thread: CommentThread) => CommentExcerpt;
  onToggleExpanded: (next: boolean) => void;
  onDismiss: () => void;
  onSelectThread: (thread: CommentThread) => void;
  onLocateThread: (thread: CommentThread) => void;
  onOpenThreadDetail: (thread: CommentThread) => void;
  onReply: (threadId: string, body: string) => void;
  onResolve: (thread: CommentThread) => void;
} & CommentMessageHandlers) {
  const [replyDraft, setReplyDraft] = useState('');
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const currentIndex = thread
    ? openThreads.findIndex((t) => t.id === thread.id)
    : -1;
  const totalOpen = openThreads.length;
  const canStep = currentIndex !== -1 && totalOpen > 1;

  const stepThread = useCallback(
    (delta: -1 | 1) => {
      if (!canStep) return;
      const nextIdx = (currentIndex + delta + totalOpen) % totalOpen;
      const next = openThreads[nextIdx];
      if (next) {
        setReplyDraft('');
        onSelectThread(next);
      }
    },
    [canStep, currentIndex, onSelectThread, openThreads, totalOpen],
  );

  const headerPanResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) =>
          Math.abs(gesture.dy) > 10 || Math.abs(gesture.dx) > 16,
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dy > 34 && Math.abs(gesture.dy) > Math.abs(gesture.dx)) {
            onToggleExpanded(false);
          } else if (Math.abs(gesture.dx) > 42) {
            stepThread(gesture.dx < 0 ? 1 : -1);
          }
        },
      }),
    [onToggleExpanded, stepThread],
  );

  if (!thread) return null;

  const latest = thread.messages.at(-1) ?? thread.messages[0];
  const excerpt = getExcerpt(thread);

  if (!expanded) {
    const replyCount = thread.messages.length - 1;
    const badgeLabel =
      hitThreadsCount > 1
        ? `${hitThreadsCount} 条重叠`
        : replyCount > 0
          ? `${thread.messages.length} 条`
          : canStep
            ? `${currentIndex + 1}/${totalOpen}`
            : '展开';

    return (
      <CommentPeekPill
        author={latest.author}
        body={latest.body}
        badgeLabel={badgeLabel}
        onPress={() => onToggleExpanded(true)}
      />
    );
  }

  function submitReply() {
    const trimmed = replyDraft.trim();
    if (!thread || !trimmed) return;
    try {
      onReply(thread.id, trimmed);
      setReplyDraft('');
      requestAnimationFrame(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      });
    } catch (err) {
      Alert.alert('回复失败', String(err));
    }
  }

  return (
    <View style={styles.card}>
      <View {...headerPanResponder.panHandlers} style={styles.topZone}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="收起评论卡片"
          onPress={() => onToggleExpanded(false)}
          style={styles.handleWrap}
        >
          <View style={styles.handle} />
        </Pressable>

        <View style={styles.header}>
          {canStep ? (
            <View style={styles.stepper}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="上一条评论"
                hitSlop={6}
                onPress={() => stepThread(-1)}
                style={({ pressed }) => [
                  styles.stepBtn,
                  pressed && styles.pressedSurface,
                ]}
              >
                <ChevronLeft size={16} color={colors.brand} strokeWidth={2.2} />
              </Pressable>
              <Text style={styles.stepLabel}>
                {currentIndex + 1} / {totalOpen}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="下一条评论"
                hitSlop={6}
                onPress={() => stepThread(1)}
                style={({ pressed }) => [
                  styles.stepBtn,
                  pressed && styles.pressedSurface,
                ]}
              >
                <ChevronRight
                  size={16}
                  color={colors.brand}
                  strokeWidth={2.2}
                />
              </Pressable>
            </View>
          ) : (
            <Text style={styles.singleLabel}>讨论</Text>
          )}

          <View style={styles.controls}>
            {editable && !thread.resolved && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="标记为已解决"
                onPress={() => onResolve(thread)}
                style={({ pressed }) => [
                  styles.resolvePill,
                  pressed && styles.resolvePillPressed,
                ]}
              >
                <Check size={13} color={colors.success} strokeWidth={2.6} />
                <Text style={styles.resolvePillText}>解决</Text>
              </Pressable>
            )}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="全屏查看该讨论"
              hitSlop={6}
              onPress={() => onOpenThreadDetail(thread)}
              style={({ pressed }) => [
                styles.iconBtn,
                pressed && styles.pressedSurface,
              ]}
            >
              <Maximize2 size={15} color={colors.textMuted} strokeWidth={2} />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="关闭悬浮评论"
              hitSlop={6}
              onPress={onDismiss}
              style={({ pressed }) => [
                styles.iconBtn,
                pressed && styles.pressedSurface,
              ]}
            >
              <X size={16} color={colors.textMuted} strokeWidth={2.1} />
            </Pressable>
          </View>
        </View>

        <View style={styles.quoteRow}>
          <QuoteBanner
            excerpt={excerpt}
            compact
            onPress={
              excerpt.state === 'live'
                ? () => onLocateThread(thread)
                : undefined
            }
          />
        </View>
      </View>

      <ThreadMessageList
        thread={thread}
        editable={editable}
        user={user}
        scrollRef={scrollRef}
        style={styles.messagesScroll}
        contentContainerStyle={styles.messagesContent}
        getReactions={getReactions}
        onEditMessage={onEditMessage}
        onDeleteMessage={onDeleteMessage}
        onToggleReaction={onToggleReaction}
      />

      {editable && !thread.resolved && (
        <CommentComposer
          value={replyDraft}
          onChangeText={setReplyDraft}
          onSubmit={submitReply}
          mentionCandidates={mentionCandidates}
          placeholder="回复讨论…"
          compact
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 10,
    marginBottom: 8,
    borderRadius: radius.lg,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 10,
    overflow: 'hidden',
  },
  topZone: {
    backgroundColor: colors.canvas,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderSubtle,
  },
  handleWrap: {
    alignItems: 'center',
    paddingTop: 7,
    paddingBottom: 2,
  },
  handle: {
    width: 32,
    height: 3.5,
    borderRadius: 2,
    backgroundColor: colors.inputBorder,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 8,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: 2,
    paddingVertical: 2,
  },
  stepBtn: {
    width: 28,
    height: 26,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text,
    minWidth: 34,
    textAlign: 'center',
  },
  singleLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
    paddingLeft: 2,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  resolvePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: '#EAF4EE',
  },
  resolvePillPressed: {
    backgroundColor: '#D8ECDF',
  },
  resolvePillText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.success,
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressedSurface: {
    backgroundColor: colors.surfaceStrong,
  },
  quoteRow: {
    paddingHorizontal: 12,
    paddingBottom: 9,
  },
  messagesScroll: {
    maxHeight: 210,
  },
  messagesContent: {
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
});
