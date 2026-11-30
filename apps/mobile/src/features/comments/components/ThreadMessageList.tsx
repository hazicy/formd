import {
  isOwnCommentMessage,
  type CommentMessage,
  type CommentThread,
} from '@formd/client';
import type { PresenceUser } from '@formd/shared';
import { useState, type ComponentRef, type RefObject } from 'react';
import { ScrollView, type ViewStyle } from 'react-native';
import type { CommentMessageHandlers } from '../types';
import { useMessageEditing } from '../useMessageEditing';
import { CommentMessageRow } from './CommentMessageRow';
import { MessageActionSheet } from './MessageActionSheet';

export function ThreadMessageList({
  thread,
  editable,
  user,
  scrollRef,
  style,
  contentContainerStyle,
  getReactions,
  onEditMessage,
  onDeleteMessage,
  onToggleReaction,
}: {
  thread: CommentThread;
  editable: boolean;
  user?: PresenceUser;
  scrollRef?: RefObject<ComponentRef<typeof ScrollView> | null>;
  style?: ViewStyle;
  contentContainerStyle?: ViewStyle;
} & CommentMessageHandlers) {
  const [actionTarget, setActionTarget] = useState<CommentMessage | null>(null);
  const {
    editing,
    startEdit,
    updateBody,
    cancelEdit,
    saveEdit,
    confirmDelete,
  } = useMessageEditing({ onEditMessage, onDeleteMessage });

  return (
    <>
      <ScrollView
        ref={scrollRef}
        style={style}
        contentContainerStyle={contentContainerStyle}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {thread.messages.map((msg, idx) => {
          const isEditingThis =
            editing?.threadId === thread.id && editing.message === msg;
          return (
            <CommentMessageRow
              key={`${msg.createdAt}-${idx}`}
              message={msg}
              isReply={idx > 0}
              editable={editable}
              isEditing={isEditingThis}
              editBody={isEditingThis ? editing.body : undefined}
              reactions={getReactions(thread.id, msg)}
              onOpenActions={() => setActionTarget(msg)}
              onChangeEditBody={updateBody}
              onCancelEdit={cancelEdit}
              onSaveEdit={saveEdit}
              onToggleReaction={(emoji) =>
                onToggleReaction(thread.id, msg, emoji)
              }
            />
          );
        })}
      </ScrollView>

      <MessageActionSheet
        visible={Boolean(actionTarget)}
        editable={editable}
        isOwn={
          Boolean(actionTarget) &&
          editable &&
          Boolean(user) &&
          isOwnCommentMessage(actionTarget!, user!.id)
        }
        authorName={actionTarget?.author ?? ''}
        preview={actionTarget?.body ?? ''}
        reactions={actionTarget ? getReactions(thread.id, actionTarget) : []}
        onClose={() => setActionTarget(null)}
        onToggleReaction={(emoji) => {
          if (actionTarget) onToggleReaction(thread.id, actionTarget, emoji);
        }}
        onEdit={() => {
          if (actionTarget) startEdit(thread.id, actionTarget);
        }}
        onDelete={() => {
          if (actionTarget) confirmDelete(thread.id, actionTarget);
        }}
      />
    </>
  );
}
