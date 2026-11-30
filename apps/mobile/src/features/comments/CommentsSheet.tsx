import {
  MAX_COMMENT_LENGTH,
  isOwnCommentMessage,
  type CommentExcerpt,
  type CommentMessage,
  type CommentThread,
} from '@formd/client';
import type { PresenceUser } from '@formd/shared';
import {
  CheckCircle2,
  LocateFixed,
  MessageSquarePlus,
  Pencil,
  RotateCcw,
  Send,
  Trash2,
  X,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius } from '../../components/ui';
import { getAvatarInitial } from '../../lib/profile';
import {
  MentionSuggestionBar,
  MentionText,
  ReactionRow,
  colorForAuthor,
  formatRelativeTime,
} from './CommentWidgets';

type TabKind = 'open' | 'resolved';

export function CommentsSheet({
  visible,
  editable,
  user,
  threads,
  activeThreadId,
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
  mentionCandidates: readonly string[];
  getExcerpt: (thread: CommentThread) => CommentExcerpt;
  getReactions: (
    threadId: string,
    message: CommentMessage,
  ) => { label: string; count: number; authorHasReacted: boolean }[];
  onClose: () => void;
  onSelectThread: (threadId: string | null) => void;
  onLocateThread: (thread: CommentThread) => void;
  onNewDocumentComment: () => void;
  onReply: (threadId: string, body: string) => void;
  onSetResolved: (threadId: string, resolved: boolean) => void;
  onEditMessage: (
    threadId: string,
    message: CommentMessage,
    body: string,
  ) => void;
  onDeleteMessage: (threadId: string, message: CommentMessage) => void;
  onToggleReaction: (
    threadId: string,
    message: CommentMessage,
    emoji: string,
  ) => void;
}) {
  const insets = useSafeAreaInsets();
  const [manualTab, setManualTab] = useState<{
    forThread: string | null;
    tab: TabKind;
  } | null>(null);
  const [replyTargetId, setReplyTargetId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [editing, setEditing] = useState<{
    threadId: string;
    message: CommentMessage;
    body: string;
  } | null>(null);

  const openThreads = useMemo(
    () => threads.filter((t) => !t.resolved),
    [threads],
  );
  const resolvedThreads = useMemo(
    () => threads.filter((t) => t.resolved),
    [threads],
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

  function setTab(nextTab: TabKind) {
    setManualTab({ forThread: activeThreadId, tab: nextTab });
  }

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

  function submitReply(threadId: string) {
    const trimmed = replyDraft.trim();
    if (!trimmed) return;
    try {
      onReply(threadId, trimmed);
      setReplyDraft('');
      setReplyTargetId(null);
    } catch (err) {
      Alert.alert('回复失败', String(err));
    }
  }

  function submitEdit() {
    if (!editing) return;
    const trimmed = editing.body.trim();
    if (!trimmed) return;
    try {
      onEditMessage(editing.threadId, editing.message, trimmed);
      setEditing(null);
    } catch (err) {
      Alert.alert('编辑失败', String(err));
    }
  }

  function confirmDelete(threadId: string, message: CommentMessage) {
    Alert.alert('删除评论', '确定要删除这条评论吗？', [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: () => onDeleteMessage(threadId, message),
      },
    ]);
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, 14) + 6 },
          ]}
        >
          <View style={styles.handleWrap}>
            <View style={styles.handle} />
          </View>

          <View style={styles.header}>
            <View style={styles.tabs}>
              <Pressable
                onPress={() => setTab('open')}
                style={[styles.tab, tab === 'open' && styles.tabActive]}
              >
                <Text
                  style={[
                    styles.tabText,
                    tab === 'open' && styles.tabTextActive,
                  ]}
                >
                  未解决 ({openThreads.length})
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setTab('resolved')}
                style={[styles.tab, tab === 'resolved' && styles.tabActive]}
              >
                <Text
                  style={[
                    styles.tabText,
                    tab === 'resolved' && styles.tabTextActive,
                  ]}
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
                  <MessageSquarePlus
                    size={15}
                    color={colors.brand}
                    strokeWidth={2}
                  />
                  <Text style={styles.newDocBtnText}>全文评论</Text>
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

          <ScrollView
            style={styles.list}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {visibleThreads.length === 0 ? (
              <View style={styles.emptyWrap}>
                <Text style={styles.emptyTitle}>
                  {tab === 'open' ? '暂无未解决的评论' : '暂无已解决的评论'}
                </Text>
                <Text style={styles.emptySubtitle}>
                  {tab === 'open'
                    ? '在正文中选中文字后点击底部「评论」，或点击右上角「全文评论」发起讨论。'
                    : '标记为已解决的讨论会归档在这里。'}
                </Text>
              </View>
            ) : (
              visibleThreads.map((thread) => {
                const isActive = thread.id === activeThreadId;
                const excerpt = getExcerpt(thread);
                const isReplying = replyTargetId === thread.id;

                return (
                  <View
                    key={thread.id}
                    style={[
                      styles.card,
                      isActive && styles.cardActive,
                      thread.resolved && styles.cardResolved,
                    ]}
                  >
                    <View style={styles.cardTop}>
                      <Pressable
                        disabled={excerpt.state !== 'live'}
                        onPress={() => {
                          onSelectThread(thread.id);
                          onLocateThread(thread);
                        }}
                        style={({ pressed }) => [
                          styles.quoteWrap,
                          pressed &&
                            excerpt.state === 'live' &&
                            styles.pressedSurface,
                        ]}
                      >
                        <View
                          style={[
                            styles.quoteBar,
                            excerpt.state === 'document' &&
                              styles.quoteBarDocument,
                            excerpt.state === 'deleted' &&
                              styles.quoteBarDeleted,
                          ]}
                        />
                        <Text
                          style={[
                            styles.quoteText,
                            excerpt.state === 'deleted' &&
                              styles.quoteTextDeleted,
                            excerpt.state === 'document' &&
                              styles.quoteTextDocument,
                          ]}
                          numberOfLines={2}
                        >
                          {excerpt.text}
                        </Text>
                        {excerpt.state === 'live' && (
                          <LocateFixed
                            size={13}
                            color={colors.textMuted}
                            strokeWidth={2}
                          />
                        )}
                      </Pressable>

                      {editable && (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={
                            thread.resolved ? '重新打开评论' : '标记为已解决'
                          }
                          hitSlop={8}
                          onPress={() =>
                            onSetResolved(thread.id, !thread.resolved)
                          }
                          style={({ pressed }) => [
                            styles.resolveBtn,
                            pressed && styles.pressedSurface,
                          ]}
                        >
                          {thread.resolved ? (
                            <RotateCcw
                              size={15}
                              color={colors.brandMuted}
                              strokeWidth={2}
                            />
                          ) : (
                            <CheckCircle2
                              size={16}
                              color={colors.success}
                              strokeWidth={2}
                            />
                          )}
                        </Pressable>
                      )}
                    </View>

                    <View style={styles.messages}>
                      {thread.messages.map((msg, idx) => {
                        const own =
                          editable &&
                          Boolean(user) &&
                          isOwnCommentMessage(msg, user!.id);
                        const isEditingThis =
                          editing?.threadId === thread.id &&
                          editing.message === msg;

                        return (
                          <View
                            key={`${msg.createdAt}-${idx}`}
                            style={[
                              styles.messageRow,
                              idx > 0 && styles.messageRowReply,
                            ]}
                          >
                            <View
                              style={[
                                styles.msgAvatar,
                                {
                                  backgroundColor: colorForAuthor(msg.author),
                                },
                              ]}
                            >
                              <Text style={styles.msgAvatarText}>
                                {getAvatarInitial(msg.author)}
                              </Text>
                            </View>
                            <View style={styles.msgMain}>
                              <View style={styles.msgMeta}>
                                <Text
                                  style={styles.msgAuthor}
                                  numberOfLines={1}
                                >
                                  {msg.author}
                                </Text>
                                <Text style={styles.msgTime}>
                                  {formatRelativeTime(msg.createdAt)}
                                </Text>
                                {own && !isEditingThis && (
                                  <View style={styles.ownActions}>
                                    <Pressable
                                      hitSlop={8}
                                      accessibilityLabel="编辑评论"
                                      onPress={() =>
                                        setEditing({
                                          threadId: thread.id,
                                          message: msg,
                                          body: msg.body,
                                        })
                                      }
                                    >
                                      <Pencil
                                        size={12}
                                        color={colors.textFooter}
                                        strokeWidth={2}
                                      />
                                    </Pressable>
                                    <Pressable
                                      hitSlop={8}
                                      accessibilityLabel="删除评论"
                                      onPress={() =>
                                        confirmDelete(thread.id, msg)
                                      }
                                    >
                                      <Trash2
                                        size={12}
                                        color={colors.textFooter}
                                        strokeWidth={2}
                                      />
                                    </Pressable>
                                  </View>
                                )}
                              </View>

                              {isEditingThis ? (
                                <View style={styles.editBox}>
                                  <TextInput
                                    style={styles.editInput}
                                    value={editing.body}
                                    onChangeText={(next) =>
                                      setEditing((prev) =>
                                        prev ? { ...prev, body: next } : null,
                                      )
                                    }
                                    multiline
                                    autoFocus
                                    maxLength={MAX_COMMENT_LENGTH}
                                  />
                                  <View style={styles.editActions}>
                                    <Pressable
                                      onPress={() => setEditing(null)}
                                      style={styles.editCancelBtn}
                                    >
                                      <Text style={styles.editCancelText}>
                                        取消
                                      </Text>
                                    </Pressable>
                                    <Pressable
                                      onPress={submitEdit}
                                      style={styles.editSaveBtn}
                                    >
                                      <Text style={styles.editSaveText}>
                                        保存
                                      </Text>
                                    </Pressable>
                                  </View>
                                </View>
                              ) : (
                                <MentionText text={msg.body} />
                              )}

                              <ReactionRow
                                editable={editable}
                                reactions={getReactions(thread.id, msg)}
                                onToggle={(emoji) =>
                                  onToggleReaction(thread.id, msg, emoji)
                                }
                              />
                            </View>
                          </View>
                        );
                      })}
                    </View>

                    {editable && !thread.resolved && (
                      <View style={styles.replyArea}>
                        {isReplying ? (
                          <View style={styles.replyComposerWrap}>
                            <MentionSuggestionBar
                              text={replyDraft}
                              candidates={mentionCandidates}
                              onSelect={setReplyDraft}
                            />
                            <View style={styles.replyInputRow}>
                              <TextInput
                                style={styles.replyInput}
                                value={replyDraft}
                                onChangeText={setReplyDraft}
                                placeholder="回复评论，输入 @ 提及协作者…"
                                placeholderTextColor={colors.textFooter}
                                multiline
                                autoFocus
                                maxLength={MAX_COMMENT_LENGTH}
                              />
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel="发送回复"
                                disabled={!replyDraft.trim()}
                                onPress={() => submitReply(thread.id)}
                                style={[
                                  styles.replySendBtn,
                                  !replyDraft.trim() &&
                                    styles.replySendBtnDisabled,
                                ]}
                              >
                                <Send
                                  size={14}
                                  color="#FFFFFF"
                                  strokeWidth={2.2}
                                />
                              </Pressable>
                            </View>
                          </View>
                        ) : (
                          <Pressable
                            onPress={() => {
                              setReplyTargetId(thread.id);
                              setReplyDraft('');
                            }}
                            style={({ pressed }) => [
                              styles.replyTrigger,
                              pressed && styles.pressedSurface,
                            ]}
                          >
                            <Text style={styles.replyTriggerText}>回复…</Text>
                          </Pressable>
                        )}
                      </View>
                    )}
                  </View>
                );
              })
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.overlay,
  },
  sheet: {
    backgroundColor: colors.canvas,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    height: '78%',
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.14,
    shadowRadius: 18,
    elevation: 18,
  },
  handleWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 4,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.inputBorder,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  tabs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    padding: 3,
  },
  tab: {
    paddingHorizontal: 11,
    paddingVertical: 5,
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
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  newDocBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  newDocBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.brand,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressedSurface: {
    backgroundColor: colors.surfaceStrong,
  },
  list: {
    flex: 1,
  },
  listContent: {
    padding: 14,
    gap: 12,
    paddingBottom: 28,
  },
  emptyWrap: {
    alignItems: 'center',
    paddingVertical: 52,
    paddingHorizontal: 28,
    gap: 8,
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
  card: {
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 13,
    gap: 10,
  },
  cardActive: {
    borderColor: colors.star,
    borderWidth: 1.5,
  },
  cardResolved: {
    opacity: 0.78,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  quoteWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.canvas,
    borderRadius: radius.xs,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  quoteBar: {
    width: 3,
    alignSelf: 'stretch',
    borderRadius: 2,
    backgroundColor: colors.star,
  },
  quoteBarDocument: {
    backgroundColor: colors.brandMuted,
  },
  quoteBarDeleted: {
    backgroundColor: colors.textFooter,
  },
  quoteText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.textMuted,
  },
  quoteTextDeleted: {
    textDecorationLine: 'line-through',
    color: colors.textFooter,
  },
  quoteTextDocument: {
    fontWeight: '600',
    color: colors.brand,
  },
  resolveBtn: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  messages: {
    gap: 10,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
  },
  messageRowReply: {
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
  },
  msgAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  msgAvatarText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  msgMain: {
    flex: 1,
    gap: 4,
  },
  msgMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  msgAuthor: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    flexShrink: 1,
  },
  msgTime: {
    fontSize: 11.5,
    color: colors.textFooter,
  },
  ownActions: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  editBox: {
    gap: 6,
  },
  editInput: {
    fontSize: 14,
    color: colors.text,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
    minHeight: 48,
  },
  editActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  editCancelBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.xs,
  },
  editCancelText: {
    fontSize: 12.5,
    color: colors.textMuted,
  },
  editSaveBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radius.xs,
    backgroundColor: colors.brand,
  },
  editSaveText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  replyArea: {
    paddingTop: 4,
  },
  replyTrigger: {
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  replyTriggerText: {
    fontSize: 13,
    color: colors.textFooter,
  },
  replyComposerWrap: {
    gap: 6,
  },
  replyInputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  replyInput: {
    flex: 1,
    minHeight: 38,
    maxHeight: 110,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 14,
    color: colors.text,
  },
  replySendBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  replySendBtnDisabled: {
    backgroundColor: colors.inputBorder,
  },
});
