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
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Maximize2,
  Pencil,
  Send,
  Trash2,
  X,
} from 'lucide-react-native';
import { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { colors, radius } from '../../components/ui';
import { getAvatarInitial } from '../../lib/profile';
import {
  MentionSuggestionBar,
  MentionText,
  ReactionRow,
  colorForAuthor,
  formatRelativeTime,
} from './CommentWidgets';

export function FloatingCommentCard({
  thread,
  openThreads,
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
  onOpenAllComments,
  onReply,
  onResolve,
  onEditMessage,
  onDeleteMessage,
  onToggleReaction,
}: {
  thread: CommentThread | null;
  openThreads: readonly CommentThread[];
  expanded: boolean;
  editable: boolean;
  user?: PresenceUser;
  mentionCandidates: readonly string[];
  getExcerpt: (thread: CommentThread) => CommentExcerpt;
  getReactions: (
    threadId: string,
    message: CommentMessage,
  ) => { label: string; count: number; authorHasReacted: boolean }[];
  onToggleExpanded: (next: boolean) => void;
  onDismiss: () => void;
  onSelectThread: (thread: CommentThread) => void;
  onLocateThread: (thread: CommentThread) => void;
  onOpenAllComments: () => void;
  onReply: (threadId: string, body: string) => void;
  onResolve: (thread: CommentThread) => void;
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
  const [replyDraft, setReplyDraft] = useState('');
  const [editing, setEditing] = useState<{
    message: CommentMessage;
    body: string;
  } | null>(null);

  if (!thread) return null;

  const currentIndex = openThreads.findIndex((t) => t.id === thread.id);
  const totalOpen = openThreads.length;
  const canStep = currentIndex !== -1 && totalOpen > 1;
  const latest = thread.messages.at(-1) ?? thread.messages[0];
  const excerpt = getExcerpt(thread);

  function stepThread(delta: -1 | 1) {
    if (!canStep) return;
    const nextIdx = (currentIndex + delta + totalOpen) % totalOpen;
    const next = openThreads[nextIdx];
    if (next) {
      setReplyDraft('');
      setEditing(null);
      onSelectThread(next);
    }
  }

  function submitReply() {
    const trimmed = replyDraft.trim();
    if (!thread || !trimmed) return;
    try {
      onReply(thread.id, trimmed);
      setReplyDraft('');
    } catch (err) {
      Alert.alert('回复失败', String(err));
    }
  }

  function submitEdit() {
    if (!thread || !editing) return;
    const trimmed = editing.body.trim();
    if (!trimmed) return;
    try {
      onEditMessage(thread.id, editing.message, trimmed);
      setEditing(null);
    } catch (err) {
      Alert.alert('编辑失败', String(err));
    }
  }

  function confirmDelete(message: CommentMessage) {
    if (!thread) return;
    Alert.alert('删除评论', '确定要删除这条评论吗？', [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: () => onDeleteMessage(thread.id, message),
      },
    ]);
  }

  // Collapsed Craft-style Floating Peek Pill
  if (!expanded) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`展开评论：${latest.author} ${latest.body}`}
        onPress={() => onToggleExpanded(true)}
        style={({ pressed }) => [styles.peekPill, pressed && styles.pressedFade]}
      >
        <View
          style={[
            styles.peekAvatar,
            { backgroundColor: colorForAuthor(latest.author) },
          ]}
        >
          <Text style={styles.peekAvatarText}>
            {getAvatarInitial(latest.author)}
          </Text>
        </View>
        <Text style={styles.peekPreview} numberOfLines={1}>
          <Text style={styles.peekAuthor}>{latest.author}：</Text>
          {latest.body}
        </Text>
        <View style={styles.peekRight}>
          <Text style={styles.peekCount}>
            {thread.messages.length > 1
              ? `${thread.messages.length} 条`
              : currentIndex !== -1 && totalOpen > 1
                ? `${currentIndex + 1}/${totalOpen}`
                : '查看'}
          </Text>
          <ChevronUp size={14} color={colors.warning} strokeWidth={2.2} />
        </View>
      </Pressable>
    );
  }

  // Expanded Non-Modal Craft × VS Code Floating Card
  return (
    <View style={styles.card}>
      {/* VS Code-style Compact Peek Header */}
      <View style={styles.header}>
        <Pressable
          disabled={excerpt.state !== 'live'}
          onPress={() => onLocateThread(thread)}
          style={styles.quoteBtn}
        >
          <View style={styles.quoteBar} />
          <Text style={styles.quoteText} numberOfLines={1}>
            {excerpt.text}
          </Text>
        </Pressable>

        <View style={styles.headerControls}>
          {canStep && (
            <View style={styles.stepper}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="上一条评论"
                hitSlop={6}
                onPress={() => stepThread(-1)}
                style={({ pressed }) => [
                  styles.iconBtn,
                  pressed && styles.pressedSurface,
                ]}
              >
                <ChevronLeft
                  size={15}
                  color={colors.textMuted}
                  strokeWidth={2.2}
                />
              </Pressable>
              <Text style={styles.stepLabel}>
                {currentIndex + 1}/{totalOpen}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="下一条评论"
                hitSlop={6}
                onPress={() => stepThread(1)}
                style={({ pressed }) => [
                  styles.iconBtn,
                  pressed && styles.pressedSurface,
                ]}
              >
                <ChevronRight
                  size={15}
                  color={colors.textMuted}
                  strokeWidth={2.2}
                />
              </Pressable>
            </View>
          )}

          {editable && !thread.resolved && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="标记为已解决"
              hitSlop={6}
              onPress={() => onResolve(thread)}
              style={({ pressed }) => [
                styles.iconBtn,
                pressed && styles.pressedSurface,
              ]}
            >
              <CheckCircle2
                size={16}
                color={colors.success}
                strokeWidth={2.1}
              />
            </Pressable>
          )}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="查看全部评论"
            hitSlop={6}
            onPress={onOpenAllComments}
            style={({ pressed }) => [
              styles.iconBtn,
              pressed && styles.pressedSurface,
            ]}
          >
            <Maximize2 size={14} color={colors.textMuted} strokeWidth={2} />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="收起悬浮评论"
            hitSlop={6}
            onPress={onDismiss}
            style={({ pressed }) => [
              styles.iconBtn,
              pressed && styles.pressedSurface,
            ]}
          >
            <X size={15} color={colors.textMuted} strokeWidth={2.1} />
          </Pressable>
        </View>
      </View>

      {/* Scrollable Message Stream */}
      <ScrollView
        style={styles.messagesScroll}
        contentContainerStyle={styles.messagesContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {thread.messages.map((msg, idx) => {
          const own =
            editable && Boolean(user) && isOwnCommentMessage(msg, user!.id);
          const isEditingThis = editing?.message === msg;
          return (
            <View
              key={`${msg.createdAt}-${idx}`}
              style={[styles.msgRow, idx > 0 && styles.msgRowDivider]}
            >
              <View
                style={[
                  styles.msgAvatar,
                  { backgroundColor: colorForAuthor(msg.author) },
                ]}
              >
                <Text style={styles.msgAvatarText}>
                  {getAvatarInitial(msg.author)}
                </Text>
              </View>
              <View style={styles.msgMain}>
                <View style={styles.msgMeta}>
                  <Text style={styles.msgAuthor} numberOfLines={1}>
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
                          setEditing({ message: msg, body: msg.body })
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
                        onPress={() => confirmDelete(msg)}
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
                        <Text style={styles.editCancelText}>取消</Text>
                      </Pressable>
                      <Pressable
                        onPress={submitEdit}
                        style={styles.editSaveBtn}
                      >
                        <Text style={styles.editSaveText}>保存</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <MentionText text={msg.body} />
                )}

                <ReactionRow
                  editable={editable}
                  reactions={getReactions(thread.id, msg)}
                  onToggle={(emoji) => onToggleReaction(thread.id, msg, emoji)}
                />
              </View>
            </View>
          );
        })}
      </ScrollView>

      {/* Compact Inline Reply Bar */}
      {editable && !thread.resolved && (
        <View style={styles.composerWrap}>
          <MentionSuggestionBar
            text={replyDraft}
            candidates={mentionCandidates}
            onSelect={setReplyDraft}
          />
          <View style={styles.composerRow}>
            <TextInput
              style={styles.replyInput}
              value={replyDraft}
              onChangeText={setReplyDraft}
              placeholder="回复评论，输入 @ 提及协作者…"
              placeholderTextColor={colors.textFooter}
              multiline
              maxLength={MAX_COMMENT_LENGTH}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="发送回复"
              disabled={!replyDraft.trim()}
              onPress={submitReply}
              style={[
                styles.sendBtn,
                !replyDraft.trim() && styles.sendBtnDisabled,
              ]}
            >
              <Send size={13} color="#FFFFFF" strokeWidth={2.2} />
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  peekPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 12,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.pill,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: '#EBD7B2',
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  pressedFade: {
    opacity: 0.8,
  },
  peekAvatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  peekAvatarText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  peekPreview: {
    flex: 1,
    fontSize: 13,
    color: colors.textBody,
  },
  peekAuthor: {
    fontWeight: '600',
    color: colors.text,
  },
  peekRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  peekCount: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.warning,
  },
  card: {
    marginHorizontal: 12,
    marginBottom: 8,
    borderRadius: radius.lg,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.11,
    shadowRadius: 18,
    elevation: 8,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.canvas,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderSubtle,
  },
  quoteBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  quoteBar: {
    width: 3,
    height: 14,
    borderRadius: 2,
    backgroundColor: colors.star,
  },
  quoteText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
    color: colors.textMuted,
  },
  headerControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 2,
  },
  stepLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
    minWidth: 22,
    textAlign: 'center',
  },
  iconBtn: {
    width: 26,
    height: 26,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressedSurface: {
    backgroundColor: colors.surfaceStrong,
  },
  messagesScroll: {
    maxHeight: 168,
  },
  messagesContent: {
    paddingHorizontal: 13,
    paddingVertical: 10,
    gap: 9,
  },
  msgRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  msgRowDivider: {
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
  },
  msgAvatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  msgAvatarText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  msgMain: {
    flex: 1,
    gap: 3,
  },
  msgMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  msgAuthor: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.text,
    flexShrink: 1,
  },
  msgTime: {
    fontSize: 11,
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
    fontSize: 13.5,
    color: colors.text,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: radius.sm,
    paddingHorizontal: 9,
    paddingVertical: 6,
    minHeight: 40,
  },
  editActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  editCancelBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  editCancelText: {
    fontSize: 12,
    color: colors.textMuted,
  },
  editSaveBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.xs,
    backgroundColor: colors.brand,
  },
  editSaveText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  composerWrap: {
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
    backgroundColor: colors.canvas,
    gap: 6,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  replyInput: {
    flex: 1,
    minHeight: 34,
    maxHeight: 88,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
    fontSize: 13.5,
    color: colors.text,
  },
  sendBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    backgroundColor: colors.inputBorder,
  },
});
