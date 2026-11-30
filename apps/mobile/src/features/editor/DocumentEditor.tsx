import { usePreventRemove } from 'expo-router/react-navigation';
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
import type {
  EnrichedMarkdownTextInputInstance,
  HeadingLevel,
  HighlightRange,
} from 'react-native-enriched-markdown';
import { Button, colors, radius } from '../../components/ui';
import {
  CommentsSheet,
  FloatingCommentCard,
  NewCommentSheet,
  useDocumentComments,
  type CommentDraft,
} from '../comments';
import { EditorToolbar } from './EditorToolbar';
import { EnrichedMarkdownEditor } from './EnrichedMarkdownEditor';
import { LinkDialog } from './LinkDialog';
import type { TextRange } from './markdownOffsetMap';
import { COMMENT_HIGHLIGHT_COLORS } from './markdownTheme';
import { PresencePill } from './PresenceBar';
import { useEnrichedDocumentSession } from './useEnrichedDocumentSession';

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
  const editorRef = useRef<EnrichedMarkdownTextInputInstance | null>(null);

  const {
    session,
    markdown,
    offsetMap,
    charCount,
    status,
    persistenceStatus,
    members,
    connectionId,
    plainSelection,
    markdownSelection,
    styleState,
    getContent,
    getSelectedPlainText,
    mapPlainRangeToMarkdown,
    handleChangeMarkdown,
    handleChangeText,
    handleSelectionChange,
    handleStateChange,
    locateAnchor,
    jumpToMember,
  } = useEnrichedDocumentSession(client, documentId, editorRef, user);

  const [commentsOpen, setCommentsOpen] = useState(false);
  const [pinnedThreadId, setPinnedThreadId] = useState<string | null>(
    initialThreadId ?? null,
  );
  const [floatingExpanded, setFloatingExpanded] = useState(false);
  const [commentDraft, setCommentDraft] = useState<CommentDraft | null>(null);
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const handledInitialThreadRef = useRef<string | null>(null);

  // An expanded floating comment card is a non-modal overlay. While it is
  // open, every back path (button, iOS swipe, Android back) collapses it first
  // instead of leaving the document.
  usePreventRemove(floatingExpanded, () => setFloatingExpanded(false));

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
    textValue: markdown,
    selection: markdownSelection,
    members,
    user,
    activeThreadId: pinnedThreadId,
  });

  const openThreads = useMemo(
    () => threads.filter((t) => !t.resolved),
    [threads],
  );

  const commentHighlights = useMemo<HighlightRange[]>(() => {
    const result: HighlightRange[] = [];
    for (const seg of segments) {
      const plainRange = offsetMap.markdownRangeToPlain({
        start: seg.start,
        end: seg.end,
      });
      if (plainRange.end > plainRange.start) {
        result.push({
          start: plainRange.start,
          end: plainRange.end,
          color: COMMENT_HIGHLIGHT_COLORS[seg.tier],
        });
      }
    }
    return result;
  }, [offsetMap, segments]);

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

      const scrollByLineEstimate = () => {
        const resolved = resolveSelection(session.text, thread.anchor!);
        if (!resolved) return;
        const start = Math.min(resolved.anchor, resolved.head);
        const before = session.text.toString().slice(0, start);
        const lineIndex = before.split('\n').length - 1;
        const targetY = Math.max(
          0,
          TITLE_OFFSET_PX + lineIndex * APPROX_LINE_HEIGHT - 90,
        );
        scrollViewRef.current?.scrollTo({ y: targetY, animated: true });
      };

      const editor = editorRef.current;
      if (!editor) {
        scrollByLineEstimate();
        return;
      }

      editor
        .getCaretRect()
        .then((rect) => {
          const targetY = Math.max(0, TITLE_OFFSET_PX + rect.y - 90);
          scrollViewRef.current?.scrollTo({ y: targetY, animated: true });
        })
        .catch(scrollByLineEstimate);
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
  const hasSelection = plainSelection.end > plainSelection.start;

  const openNewCommentFromSelection = useCallback(() => {
    const selectedText = getSelectedPlainText(plainSelection);
    const draft = buildDraftFromSelection(markdownSelection, selectedText);
    if (!draft) return;
    setCommentDraft(draft);
  }, [
    buildDraftFromSelection,
    getSelectedPlainText,
    markdownSelection,
    plainSelection,
  ]);

  const handleContextMenuComment = useCallback(
    (range: TextRange, selectedText: string) => {
      const mdRange = mapPlainRangeToMarkdown(range);
      const draft = buildDraftFromSelection(mdRange, selectedText);
      if (!draft) return;
      setCommentDraft(draft);
    },
    [buildDraftFromSelection, mapPlainRangeToMarkdown],
  );

  const handleToggleHeading = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (!styleState.heading.isActive) {
      editor.toggleHeading(1);
    } else if (styleState.heading.level < 3) {
      editor.toggleHeading((styleState.heading.level + 1) as HeadingLevel);
    } else {
      editor.toggleHeading(styleState.heading.level);
    }
  }, [styleState.heading.isActive, styleState.heading.level]);

  const handleSubmitLink = useCallback(
    (url: string, label?: string) => {
      const editor = editorRef.current;
      if (!editor) return;
      if (styleState.link.isActive || hasSelection) {
        editor.setLink(url);
      } else {
        editor.insertLink(label ?? url, url);
      }
    },
    [hasSelection, styleState.link.isActive],
  );

  function handlePublishComment(draft: CommentDraft, body: string) {
    try {
      const id = createComment(draft, body);
      setCommentDraft(null);
      if (id) {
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
          accessibilityLabel="返回"
          icon={
            <ChevronLeft size={20} color={colors.brand} strokeWidth={2.2} />
          }
          hitSlop={8}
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
            icon={
              <Share2 size={18} color={colors.brandMuted} strokeWidth={2} />
            }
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
        <EnrichedMarkdownEditor
          editorRef={editorRef}
          defaultValue={markdown}
          editable={editable}
          highlights={commentHighlights}
          onChangeMarkdown={handleChangeMarkdown}
          onChangeText={handleChangeText}
          onChangeSelection={(nextSel) => {
            handleSelectionChange(nextSel);
            if (pinnedThreadId && !floatingExpanded) {
              setPinnedThreadId(null);
            }
          }}
          onChangeState={handleStateChange}
          onCommentSelection={handleContextMenuComment}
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
        charCount={charCount}
        styleState={styleState}
        onComment={openNewCommentFromSelection}
        onToggleHeading={handleToggleHeading}
        onToggleBold={() => editorRef.current?.toggleBold()}
        onToggleItalic={() => editorRef.current?.toggleItalic()}
        onToggleUnderline={() => editorRef.current?.toggleUnderline()}
        onToggleStrikethrough={() => editorRef.current?.toggleStrikethrough()}
        onToggleUnorderedList={() => editorRef.current?.toggleUnorderedList()}
        onToggleOrderedList={() => editorRef.current?.toggleOrderedList()}
        onToggleLink={() => setLinkDialogOpen(true)}
      />

      <LinkDialog
        visible={linkDialogOpen}
        initialUrl={styleState.link.destination}
        initialText={getSelectedPlainText(plainSelection)}
        hasActiveLink={styleState.link.isActive}
        hasSelection={hasSelection}
        onClose={() => setLinkDialogOpen(false)}
        onSubmit={handleSubmitLink}
        onRemove={() => editorRef.current?.removeLink()}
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
