import type * as Y from 'yjs';
import { DocumentComments, type CommentInboxItem } from '@formd/client';
import { type DocumentMeta } from '@formd/shared';

/**
 * Builds the unresolved mentions and replies addressed to `name`.
 * Comments live inside each document's Yjs state, so the inbox is derived by
 * scanning the given documents rather than read from a separate store.
 */
export function buildCommentInbox(
  name: string,
  entries: Iterable<[Pick<DocumentMeta, 'id' | 'title'>, Y.Doc]>,
): CommentInboxItem[] {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const mention = new RegExp(
    `(?<![a-zA-Z0-9_.+@])@${escaped}(?![\\p{L}\\p{N}_])`,
    'u',
  );
  const items: CommentInboxItem[] = [];
  for (const [meta, doc] of entries) {
    for (const thread of new DocumentComments(doc, () => '', () => '').list()) {
      if (thread.resolved) continue;
      const latest = thread.messages.at(-1)!;
      let mentioned: (typeof thread.messages)[number] | undefined;
      for (const message of thread.messages) {
        if (message.author.trim() !== name && mention.test(message.body)) {
          mentioned = message;
        }
      }
      const reply =
        thread.messages[0].author.trim() === name &&
        latest.author.trim() !== name;
      if (!mentioned && !reply) continue;
      const useReply =
        reply && (!mentioned || latest.createdAt > mentioned.createdAt);
      items.push({
        documentId: meta.id,
        documentTitle: meta.title,
        threadId: thread.id,
        anchor: thread.anchor,
        reason: useReply ? 'reply' : 'mention',
        message: useReply ? latest : mentioned!,
      });
    }
  }
  return items.sort((a, b) => b.message.createdAt - a.message.createdAt);
}
