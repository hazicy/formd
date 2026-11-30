import {
  resolveSelection,
  type CommentThread,
  type FormdApi,
} from '@formd/client';
import type { PresenceUser } from '@formd/shared';
import {
  ChevronLeft,
  MessageSquare,
  MessageSquarePlus,
  Share2,
  Star,
  Trash2,
} from 'lucide-react-native';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type MutableRefObject,
} from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Button, colors, radius } from '../../components/ui';
import {
  CommentsSheet,
  FloatingCommentCard,
  NewCommentSheet,
  useDocumentComments,
  type CommentDraft,
} from '../comments';
import { EditorToolbar } from './EditorToolbar';
import { LiveMarkdownEditor } from './LiveMarkdownEditor';
import { PresencePill } from './PresenceBar';
import { useYjsTextBridge } from './useYjsTextBridge';

const APPROX_LINE_HEIGHT = 27;
const TITLE_OFFSET_PX = 84;

export function DocumentEditor({
  client,
  documentId,
  user,
  initialThreadId,
  title,
  isFavorite = false,
  contentGetterRef,
  onBack,
  onToggleFavorite,
  onShare,
  onChangeTitle,
  onBlurTitle,
  onDelete,
}: {
  client: FormdApi;
  documentId: string;
  user?: PresenceUser;
  initialThreadId?: string;
  title: string;
  isFavorite?: boolean;
  contentGetterRef: MutableRefObject<() => string>;
  onBack: () => void;
  onToggleFavorite?: () => void;
  onShare: () => void;
  onChangeTitle: (value: string) => void;
  onBlurTitle: () => void;
  onDelete: () => void;
}) {
  const scrollViewRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const {
    session,
    value,
    status,
    persistenceStatus,
    members,
    connectionId,
    selection,
    forcedSelection,
    getContent,
    handleChangeText,
    handleSelectionChange,
    applyEdit,
    locateAnchor,
    jumpToMember,
  } = useYjsTextBridge(client, documentId, user);

  const [commentsOpen, setCommentsOpen] = useState(false);
  const [pinnedThreadId, setPinnedThreadId] = useState<string | null>(
    initialThreadId ?? null,
  );
  const [floatingExpanded, setFloatingExpanded] = useState(false);
  const [commentDraft, setCommentDraft] = useState<CommentDraft | null>(null);
  const handledInitialThreadRef = useRef<string | null>(null);

  const {
    threads,
    unresolvedCount,
    segments,
    hitThreads,
    mentionCandidates,
    buildDraftFromSelection,
    createComment,
    reply,
    setResolved,
    editMessage,
    deleteMessage,
    toggleReaction,
    getReactions,
    getExcerpt,
  } = useDocumentComments({
    session,
    textValue: value,
    selection,
    members,
    user,
    activeThreadId: pinnedThreadId,
  });

  const openThreads = useMemo(
    () => threads.filter((t) => !t.resolved),
    [threads],
  );

  // Floating card shows either the explicitly pinned thread or the thread under cursor
  const floatingThread = useMemo<CommentThread | null>(() => {
    if (pinnedThreadId) {
      const pinned = threads.find((t) => t.id === pinnedThreadId);
      if (pinned && !pinned.resolved) return pinned;
    }
    return hitThreads[0] ?? null;
  }, [hitThreads, pinnedThreadId, threads]);

  const activeThreadId = floatingThread?.id ?? pinnedThreadId;

  useEffect(() => {
    contentGetterRef.current = getContent;
    return () => {
      contentGetterRef.current = () => '';
    };
  }, [contentGetterRef, getContent]);

  const locateAndScrollThread = useCallback(
    (thread: CommentThread) => {
      if (!thread.anchor || !session) return;
      locateAnchor(thread.anchor);
      const resolved = resolveSelection(session.text, thread.anchor);
      if (!resolved) return;
      const start = Math.min(resolved.anchor, resolved.head);
      const before = session.text.toString().slice(0, start);
      const lineIndex = before.split('\n').length - 1;
      const targetY = Math.max(
        0,
        TITLE_OFFSET_PX + lineIndex * APPROX_LINE_HEIGHT - 90,
      );
      scrollViewRef.current?.scrollTo({ y: targetY, animated: true });
    },
    [locateAnchor, session],
  );

  // Deep-link from inbox: focus & expand non-modal floating card and scroll to passage
  useEffect(() => {
    if (
      !initialThreadId ||
      handledInitialThreadRef.current === initialThreadId ||
      status !== 'connected'
    ) {
      return;
    }
    const target = threads.find((t) => t.id === initialThreadId);
    if (!target) return;
    handledInitialThreadRef.current = initialThreadId;
    const frame = requestAnimationFrame(() => {
      setPinnedThreadId(target.id);
      setFloatingExpanded(true);
      locateAndScrollThread(target);
    });
    return () => cancelAnimationFrame(frame);
  }, [initialThreadId, locateAndScrollThread, status, threads]);

  const editable = status === 'connected' || status === 'offline';
  const hasSelection = selection.end > selection.start;

  function openNewCommentFromSelection() {
    const draft = buildDraftFromSelection(selection);
    if (!draft) return;
    setCommentDraft(draft);
  }

  function handlePublishComment(draft: CommentDraft, body: string) {
    try {
      const id = createComment(draft, body);
      setCommentDraft(null);
      if (id) {
        // Non-disruptive: keep user in document, highlight new comment in collapsed floating pill
        setPinnedThreadId(id);
        setFloatingExpanded(false);
      }
    } catch (err) {
      Alert.alert('发布评论失败', String(err));
    }
  }

  function handleResolveFromFloating(thread: CommentThread) {
    const idx = openThreads.findIndex((t) => t.id === thread.id);
    const remaining = openThreads.filter((t) => t.id !== thread.id);
    setResolved(thread.id, true);
    if (remaining.length > 0) {
      const next = remaining[Math.min(idx, remaining.length - 1)];
      setPinnedThreadId(next.id);
      locateAndScrollThread(next);
    } else {
      setPinnedThreadId(null);
      setFloatingExpanded(false);
    }
  }

  return (
    <View style={styles.sheet}>
      <View style={styles.topBar}>
        <Button
          size="icon"
          variant="subtle"
          accessibilityLabel="返回文档列表"
          icon={<ChevronLeft size={20} color={colors.brand} strokeWidth={2.2} />}
          onPress={onBack}
        />
        <View style={styles.topActions}>
          <PresencePill
            status={status}
            persistenceStatus={persistenceStatus}
            members={members}
            connectionId={connectionId}
            onJumpToMember={jumpToMember}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`查看评论（${unresolvedCount} 条未解决）`}
            onPress={() => setCommentsOpen(true)}
            style={({ pressed }) => [
              styles.commentBtn,
              commentsOpen && styles.commentBtnActive,
              pressed && styles.commentBtnPressed,
            ]}
          >
            <MessageSquare
              size={18}
              color={unresolvedCount > 0 ? colors.brand : colors.brandMuted}
              strokeWidth={2}
            />
            {unresolvedCount > 0 && (
              <View style={styles.commentBadge}>
                <Text style={styles.commentBadgeText}>
                  {unresolvedCount > 99 ? '99+' : unresolvedCount}
                </Text>
              </View>
            )}
          </Pressable>
          {onToggleFavorite && (
            <Button
              size="icon"
              accessibilityLabel={isFavorite ? '取消收藏' : '收藏文档'}
              icon={
                <Star
                  size={18}
                  color={isFavorite ? colors.star : colors.brandMuted}
                  fill={isFavorite ? colors.star : 'transparent'}
                  strokeWidth={2}
                />
              }
              onPress={onToggleFavorite}
            />
          )}
          <Button
            size="icon"
            accessibilityLabel="导出内容"
            icon={<Share2 size={18} color={colors.brandMuted} strokeWidth={2} />}
            onPress={onShare}
          />
          <Button
            size="icon"
            accessibilityLabel="删除文档"
            icon={<Trash2 size={18} color={colors.danger} strokeWidth={2} />}
            onPress={onDelete}
          />
        </View>
      </View>

      <ScrollView
        ref={scrollViewRef}
        style={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <TextInput
          style={styles.title}
          accessibilityLabel="文档标题"
          value={title}
          placeholder="无标题文档"
          placeholderTextColor={colors.textFooter}
          maxLength={160}
          onChangeText={onChangeTitle}
          onBlur={onBlurTitle}
        />
        <View style={styles.divider} />
        <LiveMarkdownEditor
          value={value}
          editable={editable}
          selection={forcedSelection}
          commentHighlights={segments}
          onChangeText={handleChangeText}
          onSelectionChange={(nextSel) => {
            handleSelectionChange(nextSel);
            // When user taps another passage, unpin so floating card follows cursor naturally
            if (pinnedThreadId && !floatingExpanded) {
              setPinnedThreadId(null);
            }
          }}
        />

        {/* Craft-style Bottom Document Discussion Footer */}
        <View style={styles.discussionFooter}>
          <Pressable
            onPress={() => setCommentsOpen(true)}
            style={({ pressed }) => [
              styles.discussionCard,
              pressed && styles.discussionCardPressed,
            ]}
          >
            <MessageSquare
              size={15}
              color={colors.brandMuted}
              strokeWidth={1.9}
            />
            <Text style={styles.discussionLabel}>
              {unresolvedCount > 0
                ? `文档讨论 · ${unresolvedCount} 条未解决`
                : '文档讨论 · 暂无评论'}
            </Text>
          </Pressable>
          {editable && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="添加全文评论"
              onPress={() => setCommentDraft({ anchor: null, quote: '' })}
              style={({ pressed }) => [
                styles.discussionAddBtn,
                pressed && styles.discussionCardPressed,
              ]}
            >
              <MessageSquarePlus
                size={15}
                color={colors.brand}
                strokeWidth={2}
              />
              <Text style={styles.discussionAddText}>写评论</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>

      <FloatingCommentCard
        thread={floatingThread}
        openThreads={openThreads}
        expanded={floatingExpanded}
        editable={editable}
        user={user}
        mentionCandidates={mentionCandidates}
        getExcerpt={getExcerpt}
        getReactions={getReactions}
        onToggleExpanded={(next) => {
          if (next && floatingThread) setPinnedThreadId(floatingThread.id);
          setFloatingExpanded(next);
        }}
        onDismiss={() => {
          setFloatingExpanded(false);
          setPinnedThreadId(null);
        }}
        onSelectThread={(next) => {
          setPinnedThreadId(next.id);
          locateAndScrollThread(next);
        }}
        onLocateThread={locateAndScrollThread}
        onOpenAllComments={() => setCommentsOpen(true)}
        onReply={reply}
        onResolve={handleResolveFromFloating}
        onEditMessage={editMessage}
        onDeleteMessage={deleteMessage}
        onToggleReaction={toggleReaction}
      />

      <EditorToolbar
        disabled={!editable}
        hasSelection={hasSelection}
        charCount={value.length}
        onComment={openNewCommentFromSelection}
        onCommand={applyEdit}
      />

      <CommentsSheet
        visible={commentsOpen}
        editable={editable}
        user={user}
        threads={threads}
        activeThreadId={activeThreadId}
        mentionCandidates={mentionCandidates}
        getExcerpt={getExcerpt}
        getReactions={getReactions}
        onClose={() => setCommentsOpen(false)}
        onSelectThread={setPinnedThreadId}
        onLocateThread={(thread) => {
          setPinnedThreadId(thread.id);
          setFloatingExpanded(true);
          setCommentsOpen(false);
          locateAndScrollThread(thread);
        }}
        onNewDocumentComment={() => {
          setCommentsOpen(false);
          setCommentDraft({ anchor: null, quote: '' });
        }}
        onReply={reply}
        onSetResolved={setResolved}
        onEditMessage={editMessage}
        onDeleteMessage={deleteMessage}
        onToggleReaction={toggleReaction}
      />

      <NewCommentSheet
        draft={commentDraft}
        mentionCandidates={mentionCandidates}
        onClose={() => setCommentDraft(null)}
        onSubmit={handlePublishComment}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bg,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  commentBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  commentBtnActive: {
    backgroundColor: colors.surface,
  },
  commentBtnPressed: {
    backgroundColor: colors.surfaceStrong,
  },
  commentBadge: {
    position: 'absolute',
    top: 3,
    right: 2,
    minWidth: 15,
    height: 15,
    borderRadius: 8,
    paddingHorizontal: 3,
    backgroundColor: colors.star,
    alignItems: 'center',
    justifyContent: 'center',
  },
  commentBadgeText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  scroll: {
    flex: 1,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.text,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 14,
    letterSpacing: -0.5,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.borderSubtle,
    marginHorizontal: 22,
    marginBottom: 4,
  },
  discussionFooter: {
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
  discussionCard: {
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
  discussionCardPressed: {
    backgroundColor: colors.surface,
  },
  discussionLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.textMuted,
  },
  discussionAddBtn: {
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
  discussionAddText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.brand,
  },
});
