import { randomUUID } from 'node:crypto';
import type * as Y from 'yjs';
import { captureSelection, resolveSelection } from '@formd/client';
import { MAX_CONTENT_LENGTH, type PresenceMember } from '@formd/shared';

export type ExcerptMessageType =
  'previewExcerpt' | 'replaceExcerpt' | 'agent.edit';

export function isExcerptMessage(type: unknown): type is ExcerptMessageType {
  return (
    type === 'previewExcerpt' ||
    type === 'replaceExcerpt' ||
    type === 'agent.edit'
  );
}

/** Per-connection state shared between a preview and the edit that follows. */
export interface ExcerptState {
  pendingPreview?: {
    id: string;
    expected: string;
    range: ReturnType<typeof captureSelection>;
  };
}

export interface ExcerptContext {
  ydoc: Y.Doc;
  member: PresenceMember | undefined;
  state: ExcerptState;
  broadcastPresence(): void;
  /** Sends an event to every connection in the room. */
  broadcast(event: string): void;
  send(payload: object): void;
}

const CONFLICT =
  'The original text is missing or ambiguous. Read the latest document and use a unique excerpt.';

/**
 * Handles preview / replace requests that edit one unique excerpt of the
 * document, used by the web editor's suggestions and by MCP agents.
 * Throws on a malformed request so the caller can close the connection.
 */
export function handleExcerptMessage(
  message: { type: ExcerptMessageType } & Record<string, unknown>,
  ctx: ExcerptContext,
) {
  const { requestId, expected, replacement, previewId } = message;
  const previewOnly = message.type === 'previewExcerpt';
  const { ydoc, member, state } = ctx;
  if (
    typeof requestId !== 'string' ||
    requestId.length > 80 ||
    typeof expected !== 'string' ||
    (!previewOnly && typeof replacement !== 'string') ||
    !member
  )
    throw new Error('Invalid excerpt replacement');
  const reply = (error?: string) =>
    ctx.send({
      type:
        message.type === 'agent.edit'
          ? 'agent.result'
          : 'replaceExcerpt.result',
      requestId,
      error,
    });
  const text = ydoc.getText('content');
  const findStart = () => {
    const current = text.toString();
    if (!expected) return current ? -1 : 0;
    const offset = current.indexOf(expected);
    return offset >= 0 && current.indexOf(expected, offset + 1) === -1
      ? offset
      : -1;
  };
  const start = findStart();
  if (previewOnly) {
    state.pendingPreview = undefined;
    member.selection = null;
    if (start >= 0) {
      const range = captureSelection(text, start, start + expected.length);
      state.pendingPreview = { id: requestId, expected, range };
      member.selection = range;
    }
    ctx.broadcastPresence();
    reply(start < 0 ? CONFLICT : undefined);
    return;
  }
  if (previewId !== undefined && state.pendingPreview?.id !== previewId) {
    reply(CONFLICT);
    return;
  }
  const preview = previewId === undefined ? undefined : state.pendingPreview;
  if (state.pendingPreview) member.selection = null;
  state.pendingPreview = undefined;
  const range = preview && resolveSelection(text, preview.range);
  if (
    start < 0 ||
    (preview &&
      (preview.expected !== expected ||
        !range ||
        range.anchor !== start ||
        range.head !== start + expected.length))
  ) {
    ctx.broadcastPresence();
    reply(CONFLICT);
    return;
  }
  const next = replacement as string;
  if (text.length - expected.length + next.length > MAX_CONTENT_LENGTH) {
    ctx.broadcastPresence();
    reply('The edit would exceed the document size limit.');
    return;
  }
  if (expected !== next) {
    ydoc.transact(() => {
      text.delete(start, expected.length);
      text.insert(start, next);
    });
  }
  const caret = start + next.length;
  member.selection = captureSelection(text, caret, caret);
  ctx.broadcastPresence();
  if (next && expected !== next) {
    ctx.broadcast(
      JSON.stringify({
        type: 'excerpt.replaced',
        id: randomUUID(),
        memberId: member.id,
        range: captureSelection(text, start, caret),
      }),
    );
  }
  reply();
}
