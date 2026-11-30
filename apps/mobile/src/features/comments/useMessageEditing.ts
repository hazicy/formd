import type { CommentMessage } from '@formd/client';
import { useCallback, useState } from 'react';
import { Alert } from 'react-native';

export interface EditingMessageState {
  threadId: string;
  message: CommentMessage;
  body: string;
}

export function useMessageEditing({
  onEditMessage,
  onDeleteMessage,
}: {
  onEditMessage: (
    threadId: string,
    message: CommentMessage,
    body: string,
  ) => void;
  onDeleteMessage: (threadId: string, message: CommentMessage) => void;
}) {
  const [editing, setEditing] = useState<EditingMessageState | null>(null);

  const startEdit = useCallback((threadId: string, message: CommentMessage) => {
    setEditing({ threadId, message, body: message.body });
  }, []);

  const updateBody = useCallback((body: string) => {
    setEditing((prev) => (prev ? { ...prev, body } : null));
  }, []);

  const cancelEdit = useCallback(() => {
    setEditing(null);
  }, []);

  const saveEdit = useCallback(() => {
    if (!editing) return;
    const trimmed = editing.body.trim();
    if (!trimmed) return;
    try {
      onEditMessage(editing.threadId, editing.message, trimmed);
      setEditing(null);
    } catch (err) {
      Alert.alert('编辑失败', String(err));
    }
  }, [editing, onEditMessage]);

  const confirmDelete = useCallback(
    (threadId: string, message: CommentMessage) => {
      Alert.alert('删除评论', '确定要删除这条评论吗？', [
        { text: '取消', style: 'cancel' },
        {
          text: '删除',
          style: 'destructive',
          onPress: () => onDeleteMessage(threadId, message),
        },
      ]);
    },
    [onDeleteMessage],
  );

  return {
    editing,
    startEdit,
    updateBody,
    cancelEdit,
    saveEdit,
    confirmDelete,
  };
}
