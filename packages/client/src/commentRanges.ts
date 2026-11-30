import type * as Y from 'yjs';
import type { CommentThread } from './comments';
import { resolveSelection } from './presence';

export type CommentHighlightTier = 'normal' | 'overlap' | 'active';

export interface CommentHighlightSegment {
  start: number;
  length: number;
  end: number;
  threadIds: string[];
  depth: number;
  tier: CommentHighlightTier;
}

export interface CommentExcerpt {
  text: string;
  state: 'live' | 'deleted' | 'document';
}

/**
 * Projects unresolved anchored comment threads onto non-overlapping absolute
 * document ranges using a sweep-line algorithm.
 */
export function resolveCommentSegments(
  text: Y.Text,
  threads: readonly CommentThread[],
  activeThreadId?: string | null,
): CommentHighlightSegment[] {
  const docLength = text.length;
  if (docLength === 0 || threads.length === 0) return [];

  const events: Array<{ pos: number; delta: 1 | -1; threadId: string }> = [];
  for (const thread of threads) {
    if (thread.resolved || !thread.anchor) continue;
    const resolved = resolveSelection(text, thread.anchor);
    if (!resolved) continue;
    const start = Math.max(0, Math.min(resolved.anchor, resolved.head));
    const end = Math.min(docLength, Math.max(resolved.anchor, resolved.head));
    if (start >= end) continue;
    events.push({ pos: start, delta: 1, threadId: thread.id });
    events.push({ pos: end, delta: -1, threadId: thread.id });
  }

  if (events.length === 0) return [];

  events.sort((a, b) => a.pos - b.pos || a.delta - b.delta);

  const active = new Set<string>();
  const segments: CommentHighlightSegment[] = [];
  let cursor = events[0].pos;
  let i = 0;

  while (i < events.length) {
    const pos = events[i].pos;
    if (pos > cursor && active.size > 0) {
      const threadIds = [...active];
      const depth = threadIds.length;
      const tier: CommentHighlightTier =
        activeThreadId && active.has(activeThreadId)
          ? 'active'
          : depth > 1
            ? 'overlap'
            : 'normal';
      const prev = segments.at(-1);
      if (
        prev &&
        prev.end === cursor &&
        prev.tier === tier &&
        prev.depth === depth &&
        prev.threadIds.length === threadIds.length &&
        prev.threadIds.every((id, idx) => id === threadIds[idx])
      ) {
        prev.end = pos;
        prev.length = prev.end - prev.start;
      } else {
        segments.push({
          start: cursor,
          end: pos,
          length: pos - cursor,
          threadIds,
          depth,
          tier,
        });
      }
    }
    while (i < events.length && events[i].pos === pos) {
      if (events[i].delta === 1) active.add(events[i].threadId);
      else active.delete(events[i].threadId);
      i += 1;
    }
    cursor = pos;
  }

  return segments;
}

/**
 * Returns the thread IDs covering a character offset in the document.
 * Prefers strict interior `[start, end)` match, falling back to right boundary.
 */
export function findThreadsAtOffset(
  segments: readonly CommentHighlightSegment[],
  offset: number,
): string[] {
  let boundaryMatch: string[] = [];
  for (const seg of segments) {
    if (offset >= seg.start && offset < seg.end) {
      return seg.threadIds;
    }
    if (offset === seg.end) {
      boundaryMatch = seg.threadIds;
    }
    if (seg.start > offset) break;
  }
  return boundaryMatch;
}

/**
 * Extracts a human-readable excerpt for a comment thread, falling back to its
 * stored snapshot when the original anchored text has been deleted.
 */
export function extractCommentExcerpt(
  text: Y.Text,
  thread: Pick<CommentThread, 'anchor' | 'quote'>,
  maxLength = 140,
): CommentExcerpt {
  if (!thread.anchor) {
    return { text: '全文评论', state: 'document' };
  }
  const selection = resolveSelection(text, thread.anchor);
  if (selection && selection.anchor !== selection.head) {
    const from = Math.min(selection.anchor, selection.head);
    const to = Math.max(selection.anchor, selection.head);
    const live = text.toString().slice(from, Math.min(to, from + maxLength));
    if (live.trim().length > 0) {
      return {
        text: to - from > maxLength ? `${live.trim()}…` : live.trim(),
        state: 'live',
      };
    }
  }
  if (thread.quote?.trim()) {
    return {
      text: thread.quote.trim().slice(0, maxLength),
      state: 'deleted',
    };
  }
  return { text: '原文已移除', state: 'deleted' };
}
