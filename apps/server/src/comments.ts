import type * as Y from "yjs";
import { DocumentComments, type CommentInboxItem, type DocumentMeta } from "@formd/shared";
import type { StoredCommentThread, StoredCommentThreadEntry } from "./storage/index";

export function extractUnresolvedCommentThreads(doc: Y.Doc): StoredCommentThread[] {
  return new DocumentComments(
    doc,
    () => "",
    () => "",
  )
    .list()
    .filter((thread) => !thread.resolved && thread.messages.length > 0)
    .map((thread) => ({
      threadId: thread.id,
      anchor: thread.anchor,
      messages: thread.messages,
    }));
}

export function buildCommentInboxFromThreads(
  name: string,
  entries: Iterable<StoredCommentThreadEntry>,
): CommentInboxItem[] {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const mention = new RegExp(`(?<![a-zA-Z0-9_.+@])@${escaped}(?![\\p{L}\\p{N}_])`, "u");
  const items: CommentInboxItem[] = [];

  for (const { documentId, documentTitle, thread } of entries) {
    if (thread.messages.length === 0) continue;
    const latest = thread.messages.at(-1)!;
    let mentioned: (typeof thread.messages)[number] | undefined;

    for (const message of thread.messages) {
      if (message.author.trim() !== name && mention.test(message.body)) {
        mentioned = message;
      }
    }

    const reply = thread.messages[0].author.trim() === name && latest.author.trim() !== name;
    if (!mentioned && !reply) continue;
    const useReply = reply && (!mentioned || latest.createdAt > mentioned.createdAt);
    items.push({
      documentId,
      documentTitle,
      threadId: thread.threadId,
      anchor: thread.anchor,
      reason: useReply ? "reply" : "mention",
      message: useReply ? latest : mentioned!,
    });
  }

  return items.sort((a, b) => b.message.createdAt - a.message.createdAt);
}

export function buildCommentInbox(
  name: string,
  entries: Iterable<[Pick<DocumentMeta, "id" | "title">, Y.Doc]>,
): CommentInboxItem[] {
  const threads: StoredCommentThreadEntry[] = [];

  for (const [meta, doc] of entries) {
    for (const thread of extractUnresolvedCommentThreads(doc)) {
      threads.push({
        documentId: meta.id,
        documentTitle: meta.title,
        thread,
      });
    }
  }

  return buildCommentInboxFromThreads(name, threads);
}
