import {
  captureCommentAnchor,
  extractCommentExcerpt,
  findThreadsAtOffset,
  resolveCommentSegments,
  type CommentExcerpt,
  type CommentHighlightSegment,
  type CommentMessage,
  type CommentThread,
  type DocumentSession,
} from '@formd/client';
import type {
  PresenceMember,
  PresenceUser,
  RelativeSelection,
} from '@formd/shared';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { TextRange } from '../editor/markdownOffsetMap';

export interface CommentDraft {
  anchor: RelativeSelection | null;
  quote: string;
}

export function useDocumentComments({
  session,
  textValue,
  selection,
  members,
  user,
  activeThreadId,
}: {
  session: DocumentSession | null;
  textValue: string;
  selection: TextRange;
  members: readonly PresenceMember[];
  user?: PresenceUser;
  activeThreadId: string | null;
}) {
  const [rawThreads, setRawThreads] = useState<CommentThread[]>([]);

  useEffect(() => {
    if (!session) return;
    let active = true;
    const sync = () => {
      if (active) setRawThreads(session.comments.list());
    };
    queueMicrotask(sync);
    const unsubComments = session.comments.subscribe(sync);
    // Also refresh once initial Yjs sync completes (in case comments arrived in sync frame)
    const unsubSession = session.subscribe(sync);
    return () => {
      active = false;
      unsubComments();
      unsubSession();
    };
  }, [session]);

  const threads = useMemo(
    () => (session ? rawThreads : []),
    [rawThreads, session],
  );

  const unresolvedCount = useMemo(
    () => threads.filter((t) => !t.resolved).length,
    [threads],
  );

  const segments = useMemo<CommentHighlightSegment[]>(() => {
    if (!session) return [];
    // Include textValue in deps so highlight offsets recompute when document text changes
    void textValue;
    return resolveCommentSegments(session.text, threads, activeThreadId);
  }, [session, textValue, threads, activeThreadId]);

  const hitThreads = useMemo<CommentThread[]>(() => {
    if (selection.start !== selection.end || segments.length === 0) return [];
    const hitIds = findThreadsAtOffset(segments, selection.start);
    if (hitIds.length === 0) return [];
    const byId = new Map(threads.map((t) => [t.id, t]));
    return hitIds
      .map((id) => byId.get(id))
      .filter((t): t is CommentThread => Boolean(t));
  }, [segments, selection.end, selection.start, threads]);

  const mentionCandidates = useMemo<string[]>(() => {
    const names = new Set<string>();
    const selfName = user?.name.trim();
    for (const member of members) {
      const n = member.user.name.trim();
      if (n && n !== selfName) names.add(n);
    }
    for (const thread of threads) {
      for (const msg of thread.messages) {
        const n = msg.author.trim();
        if (n && n !== selfName) names.add(n);
      }
    }
    return [...names];
  }, [members, threads, user?.name]);

  const buildDraftFromSelection = useCallback(
    (sel: TextRange, explicitQuote?: string): CommentDraft | null => {
      if (!session) return null;
      const content = session.text.toString();
      const start = Math.max(0, Math.min(sel.start, sel.end));
      const end = Math.min(content.length, Math.max(sel.start, sel.end));
      if (end > start) {
        const cleanQuote = explicitQuote?.trim();
        return {
          anchor: captureCommentAnchor(session.text, start, end),
          quote:
            cleanQuote && cleanQuote.length > 0
              ? cleanQuote.slice(0, 140)
              : content.slice(start, Math.min(end, start + 140)).trim(),
        };
      }
      // Fallback: anchor the current line if non-empty, otherwise document-level comment
      const lineStart = content.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
      const nextNewline = content.indexOf('\n', start);
      const lineEnd = nextNewline === -1 ? content.length : nextNewline;
      const lineText = content.slice(lineStart, lineEnd).trim();
      if (lineText.length > 0 && lineEnd > lineStart) {
        return {
          anchor: captureCommentAnchor(session.text, lineStart, lineEnd),
          quote: lineText.slice(0, 140),
        };
      }
      return { anchor: null, quote: '' };
    },
    [session],
  );

  const createComment = useCallback(
    (draft: CommentDraft, body: string): string | null => {
      if (!session) return null;
      return session.comments.create(draft.anchor, body, draft.quote);
    },
    [session],
  );

  const reply = useCallback(
    (threadId: string, body: string) => {
      session?.comments.reply(threadId, body);
    },
    [session],
  );

  const setResolved = useCallback(
    (threadId: string, resolved: boolean) => {
      session?.comments.setResolved(threadId, resolved);
    },
    [session],
  );

  const editMessage = useCallback(
    (threadId: string, message: CommentMessage, body: string) => {
      session?.comments.editMessage(threadId, message, body);
    },
    [session],
  );

  const deleteMessage = useCallback(
    (threadId: string, message: CommentMessage) => {
      session?.comments.deleteMessage(threadId, message);
    },
    [session],
  );

  const toggleReaction = useCallback(
    (threadId: string, message: CommentMessage, emoji: string) => {
      if (!session) return;
      const actor = user?.id ?? session.user.id;
      session.comments.toggleReaction(threadId, message, emoji, actor);
    },
    [session, user?.id],
  );

  const getReactions = useCallback(
    (threadId: string, message: CommentMessage) => {
      if (!session) return [];
      const actor = user?.id ?? session.user.id;
      return session.comments.reactions(threadId, message, actor);
    },
    [session, user?.id],
  );

  const getExcerpt = useCallback(
    (thread: CommentThread): CommentExcerpt => {
      if (!session) return { text: thread.quote || '全文评论', state: 'document' };
      return extractCommentExcerpt(session.text, thread);
    },
    [session],
  );

  return {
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
  };
}
