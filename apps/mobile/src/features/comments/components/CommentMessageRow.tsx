import { MAX_COMMENT_LENGTH, type CommentMessage } from '@formd/client';
import { MoreHorizontal } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Avatar, colors, radius } from '../../../components/ui';
import { formatRelativeTime } from '../format';
import type { ReactionSummary } from '../types';
import { MentionText } from './MentionText';
import { ReactionPills } from './ReactionPills';

export function CommentMessageRow({
  message,
  isReply,
  editable,
  isEditing,
  editBody,
  reactions,
  onOpenActions,
  onChangeEditBody,
  onCancelEdit,
  onSaveEdit,
  onToggleReaction,
}: {
  message: CommentMessage;
  isReply?: boolean;
  editable: boolean;
  isEditing: boolean;
  editBody?: string;
  reactions: readonly ReactionSummary[];
  onOpenActions: () => void;
  onChangeEditBody: (next: string) => void;
  onCancelEdit: () => void;
  onSaveEdit: () => void;
  onToggleReaction: (emoji: string) => void;
}) {
  return (
    <Pressable
      disabled={!editable || isEditing}
      onLongPress={onOpenActions}
      delayLongPress={260}
      style={({ pressed }) => [
        styles.row,
        isReply && styles.rowReply,
        pressed && editable && !isEditing && styles.rowPressed,
      ]}
    >
      <Avatar name={message.author} size={28} />
      <View style={styles.main}>
        <View style={styles.meta}>
          <Text style={styles.author} numberOfLines={1}>
            {message.author}
          </Text>
          <Text style={styles.time}>
            {formatRelativeTime(message.createdAt)}
          </Text>
          {editable && !isEditing && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="更多操作与表情回应"
              hitSlop={10}
              onPress={onOpenActions}
              style={({ pressed }) => [
                styles.moreBtn,
                pressed && styles.pressedSurface,
              ]}
            >
              <MoreHorizontal
                size={15}
                color={colors.textFooter}
                strokeWidth={2}
              />
            </Pressable>
          )}
        </View>

        {isEditing ? (
          <View style={styles.editBox}>
            <TextInput
              style={styles.editInput}
              value={editBody ?? message.body}
              onChangeText={onChangeEditBody}
              multiline
              autoFocus
              maxLength={MAX_COMMENT_LENGTH}
            />
            <View style={styles.editActions}>
              <Pressable
                onPress={onCancelEdit}
                style={({ pressed }) => [
                  styles.editCancelBtn,
                  pressed && styles.pressedSurface,
                ]}
              >
                <Text style={styles.editCancelText}>取消</Text>
              </Pressable>
              <Pressable
                onPress={onSaveEdit}
                style={({ pressed }) => [
                  styles.editSaveBtn,
                  pressed && styles.pressedFade,
                ]}
              >
                <Text style={styles.editSaveText}>保存</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <>
            <MentionText text={message.body} />
            <ReactionPills
              editable={editable}
              reactions={reactions}
              onToggle={onToggleReaction}
              onAdd={onOpenActions}
            />
          </>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: radius.sm,
  },
  rowReply: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
    paddingTop: 12,
  },
  rowPressed: {
    backgroundColor: colors.surface,
  },
  main: {
    flex: 1,
    gap: 4,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  author: {
    fontSize: 13.5,
    fontWeight: '600',
    color: colors.text,
    flexShrink: 1,
  },
  time: {
    fontSize: 11.5,
    color: colors.textFooter,
  },
  moreBtn: {
    marginLeft: 'auto',
    width: 28,
    height: 24,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editBox: {
    gap: 8,
    marginTop: 2,
  },
  editInput: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 48,
  },
  editActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  editCancelBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.xs,
  },
  editCancelText: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.textMuted,
  },
  editSaveBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: radius.xs,
    backgroundColor: colors.brand,
  },
  editSaveText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  pressedSurface: {
    backgroundColor: colors.surfaceStrong,
  },
  pressedFade: {
    opacity: 0.72,
  },
});
