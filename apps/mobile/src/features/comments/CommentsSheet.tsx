import type { CommentExcerpt, CommentThread } from '@formd/client';
import type { PresenceUser } from '@formd/shared';
import {
  Check,
  ChevronLeft,
  MessageSquare,
  MessageSquarePlus,
  RotateCcw,
  X,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { BottomSheet, colors, radius } from '../../components/ui';
import { CommentComposer } from './components/CommentComposer';
import { QuoteBanner } from './components/QuoteBanner';
import { ThreadMessageList } from './components/ThreadMessageList';
import { ThreadSummaryCard } from './components/ThreadSummaryCard';
import type { CommentMessageHandlers } from './types';

type TabKind = 'open' | 'resolved';

export function CommentsSheet({
  visible,
  editable,
  user,
  threads,
  activeThreadId,
  initialDetailThreadId = null,
  mentionCandidates,
  getExcerpt,
  getReactions,
  onClose,
  onSelectThread,
  onLocateThread,
  onNewDocumentComment,
  onReply,
  onSetResolved,
  onEditMessage,
  onDeleteMessage,
  onToggleReaction,
}: {
  visible: boolean;
  editable: boolean;
  user?: PresenceUser;
  threads: readonly CommentThread[];
  activeThreadId: string | null;
  initialDetailThreadId?: string | null;
  mentionCandidates: readonly string[];
  getExcerpt: (thread: CommentThread) => CommentExcerpt;
  onClose: () => void;
  onSelectThread: (threadId: string | null) => void;
  onLocateThread: (thread: CommentThread) => void;
  onNewDocumentComment: () => void;
  onReply: (threadId: string, body: string) => void;
  onSetResolved: (threadId: string, resolved: boolean) => void;
} & CommentMessageHandlers) {
  const [manualTab, setManualTab] = useState<{
    forThread: string | null;
    tab: TabKind;
  } | null>(null);
  const [detailThreadId, setDetailThreadId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const detailScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const prevVisibleRef = useRef(false);
  useEffect(() => {
    if (visible && !prevVisibleRef.current) {
      setDetailThreadId(initialDetailThreadId);
      setReplyDraft('');
    }
    prevVisibleRef.current = visible;
  }, [initialDetailThreadId, visible]);

  const openThreads = useMemo(
    () => threads.filter((t) => !t.resolved),
    [threads],
  );
  const resolvedThreads = useMemo(
    () => threads.filter((t) => t.resolved),
    [threads],
  );

  const detailThread = useMemo(
    () =>
      detailThreadId
        ? (threads.find((t) => t.id === detailThreadId) ?? null)
        : null,
    [detailThreadId, threads],
  );

  const activeThreadTab: TabKind = useMemo(() => {
    if (!activeThreadId) return 'open';
    const target = threads.find((t) => t.id === activeThreadId);
    return target?.resolved ? 'resolved' : 'open';
  }, [activeThreadId, threads]);

  const tab: TabKind =
    manualTab && manualTab.forThread === activeThreadId
      ? manualTab.tab
      : activeThreadTab;

  const visibleThreads = useMemo(() => {
    const base = tab === 'open' ? openThreads : resolvedThreads;
    if (!activeThreadId) return base;
    const activeIndex = base.findIndex((t) => t.id === activeThreadId);
    if (activeIndex <= 0) return base;
    return [
      base[activeIndex],
      ...base.slice(0, activeIndex),
      ...base.slice(activeIndex + 1),
    ];
  }, [activeThreadId, openThreads, resolvedThreads, tab]);

  function openDetail(thread: CommentThread) {
    setDetailThreadId(thread.id);
    setReplyDraft('');
    onSelectThread(thread.id);
  }

  function backToList() {
    setDetailThreadId(null);
    setReplyDraft('');
  }

  function submitReply(threadId: string) {
    const trimmed = replyDraft.trim();
    if (!trimmed) return;
    try {
      onReply(threadId, trimmed);
      setReplyDraft('');
      requestAnimationFrame(() => {
        detailScrollRef.current?.scrollToEnd({ animated: true });
      });
    } catch (err) {
      Alert.alert('回复失败', String(err));
    }
  }

  const header = detailThread ? (
    <View style={styles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="返回评论列表"
        onPress={backToList}
        style={({ pressed }) => [
          styles.backBtn,
          pressed && styles.pressedSurface,
        ]}
      >
        <ChevronLeft size={18} color={colors.brand} strokeWidth={2.2} />
        <Text style={styles.backBtnText}>全部评论</Text>
      </Pressable>

      <View style={styles.headerActions}>
        {editable && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              detailThread.resolved ? '重新打开评论' : '标记为已解决'
            }
            onPress={() =>
              onSetResolved(detailThread.id, !detailThread.resolved)
            }
            style={({ pressed }) => [
              styles.resolvePill,
              detailThread.resolved && styles.reopenPill,
              pressed && styles.pressedFade,
            ]}
          >
            {detailThread.resolved ? (
              <>
                <RotateCcw size={13} color={colors.brand} strokeWidth={2.2} />
                <Text style={styles.reopenPillText}>重新打开</Text>
              </>
            ) : (
              <>
                <Check size={13} color={colors.success} strokeWidth={2.6} />
                <Text style={styles.resolvePillText}>解决</Text>
              </>
            )}
          </Pressable>
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="关闭评论"
          hitSlop={10}
          onPress={onClose}
          style={({ pressed }) => [
            styles.closeBtn,
            pressed && styles.pressedSurface,
          ]}
        >
          <X size={18} color={colors.textMuted} strokeWidth={2} />
        </Pressable>
      </View>
    </View>
  ) : (
    <View style={styles.header}>
      <View style={styles.tabs}>
        <Pressable
          onPress={() =>
            setManualTab({ forThread: activeThreadId, tab: 'open' })
          }
          style={[styles.tab, tab === 'open' && styles.tabActive]}
        >
          <Text style={[styles.tabText, tab === 'open' && styles.tabTextActive]}>
            未解决 ({openThreads.length})
          </Text>
        </Pressable>
        <Pressable
          onPress={() =>
            setManualTab({ forThread: activeThreadId, tab: 'resolved' })
          }
          style={[styles.tab, tab === 'resolved' && styles.tabActive]}
        >
          <Text
            style={[styles.tabText, tab === 'resolved' && styles.tabTextActive]}
          >
            已解决 ({resolvedThreads.length})
          </Text>
        </Pressable>
      </View>

      <View style={styles.headerActions}>
        {editable && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="添加全文评论"
            onPress={onNewDocumentComment}
            style={({ pressed }) => [
              styles.newDocBtn,
              pressed && styles.pressedSurface,
            ]}
          >
            <MessageSquarePlus size={15} color={colors.brand} strokeWidth={2} />
            <Text style={styles.newDocBtnText}>新建</Text>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="关闭评论"
          hitSlop={10}
          onPress={onClose}
          style={({ pressed }) => [
            styles.closeBtn,
            pressed && styles.pressedSurface,
          ]}
        >
          <X size={18} color={colors.textMuted} strokeWidth={2} />
        </Pressable>
      </View>
    </View>
  );

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      onRequestClose={detailThread ? backToList : onClose}
      header={header}
      dragThreshold={52}
      sheetStyle={styles.sheet}
    >
      {detailThread ? (
        <>
          <View style={styles.detailQuoteBox}>
            <QuoteBanner
              excerpt={getExcerpt(detailThread)}
              onPress={
                getExcerpt(detailThread).state === 'live'
                  ? () => onLocateThread(detailThread)
                  : undefined
              }
            />
          </View>

          <ThreadMessageList
            thread={detailThread}
            editable={editable}
            user={user}
            scrollRef={detailScrollRef}
            style={styles.list}
            contentContainerStyle={styles.detailContent}
            getReactions={getReactions}
            onEditMessage={onEditMessage}
            onDeleteMessage={onDeleteMessage}
            onToggleReaction={onToggleReaction}
          />

          {editable && !detailThread.resolved ? (
            <CommentComposer
              value={replyDraft}
              onChangeText={setReplyDraft}
              onSubmit={() => submitReply(detailThread.id)}
              mentionCandidates={mentionCandidates}
              placeholder="回复讨论，输入 @ 提及协作者…"
            />
          ) : detailThread.resolved ? (
            <View style={styles.resolvedFooter}>
              <Text style={styles.resolvedFooterText}>该讨论已解决</Text>
              {editable && (
                <Pressable
                  onPress={() => onSetResolved(detailThread.id, false)}
                  style={({ pressed }) => [
                    styles.reopenFooterBtn,
                    pressed && styles.pressedSurface,
                  ]}
                >
                  <RotateCcw size={13} color={colors.brand} strokeWidth={2.2} />
                  <Text style={styles.reopenFooterText}>重新打开</Text>
                </Pressable>
              )}
            </View>
          ) : null}
        </>
      ) : (
        <ScrollView
          style={styles.list}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {visibleThreads.length === 0 ? (
            <View style={styles.emptyWrap}>
              <View style={styles.emptyIconWrap}>
                <MessageSquare
                  size={22}
                  color={colors.textFooter}
                  strokeWidth={1.8}
                />
              </View>
              <Text style={styles.emptyTitle}>
                {tab === 'open' ? '暂无未解决的评论' : '暂无已解决的评论'}
              </Text>
              <Text style={styles.emptySubtitle}>
                {tab === 'open'
                  ? '在正文中选中文字后点击「评论」，或点击右上角「新建」发起全文讨论。'
                  : '标记为已解决的讨论会归档在这里。'}
              </Text>
            </View>
          ) : (
            visibleThreads.map((thread) => {
              const root = thread.messages[0];
              return (
                <ThreadSummaryCard
                  key={thread.id}
                  thread={thread}
                  excerpt={getExcerpt(thread)}
                  isActive={thread.id === activeThreadId}
                  editable={editable}
                  rootReactions={getReactions(thread.id, root)}
                  onOpenDetail={() => openDetail(thread)}
                  onLocate={() => {
                    onSelectThread(thread.id);
                    onLocateThread(thread);
                  }}
                  onToggleResolved={() =>
                    onSetResolved(thread.id, !thread.resolved)
                  }
                  onToggleRootReaction={(emoji) =>
                    onToggleReaction(thread.id, root, emoji)
                  }
                />
              );
            })
          )}
        </ScrollView>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheet: {
    height: '82%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  tabs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    padding: 3,
  },
  tab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  tabActive: {
    backgroundColor: colors.bg,
  },
  tabText: {
    fontSize: 12.5,
    fontWeight: '500',
    color: colors.textMuted,
  },
  tabTextActive: {
    color: colors.text,
    fontWeight: '600',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 8,
    paddingVertical: 6,
    marginLeft: -4,
    borderRadius: radius.pill,
  },
  backBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.brand,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  newDocBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  newDocBtnText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.brand,
  },
  resolvePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: '#EAF4EE',
  },
  resolvePillText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.success,
  },
  reopenPill: {
    backgroundColor: colors.surface,
  },
  reopenPillText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.brand,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressedSurface: {
    backgroundColor: colors.surfaceStrong,
  },
  pressedFade: {
    opacity: 0.72,
  },
  list: {
    flex: 1,
  },
  listContent: {
    padding: 14,
    gap: 10,
    paddingBottom: 24,
  },
  detailQuoteBox: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: colors.canvas,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderSubtle,
  },
  detailContent: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    paddingBottom: 20,
  },
  emptyWrap: {
    alignItems: 'center',
    paddingVertical: 56,
    paddingHorizontal: 32,
    gap: 8,
  },
  emptyIconWrap: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  emptySubtitle: {
    fontSize: 13,
    color: colors.textMeta,
    textAlign: 'center',
    lineHeight: 20,
  },
  resolvedFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  resolvedFooterText: {
    fontSize: 13,
    color: colors.textMuted,
  },
  reopenFooterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  reopenFooterText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.brand,
  },
});
