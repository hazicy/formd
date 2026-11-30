import type { CommentMessage } from '@formd/client';
import type { RelativeSelection } from '@formd/shared';

export interface CommentDraft {
  anchor: RelativeSelection | null;
  quote: string;
}

export interface ReactionSummary {
  label: string;
  count: number;
  authorHasReacted: boolean;
}

export interface CommentMessageHandlers {
  getReactions: (
    threadId: string,
    message: CommentMessage,
  ) => ReactionSummary[];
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
}
