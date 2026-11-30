import test from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import {
  DocumentComments,
  captureCommentAnchor,
  extractCommentExcerpt,
  findThreadsAtOffset,
  isOwnCommentMessage,
  resolveCommentSegments,
} from './index';

test('DocumentComments supports observeDeep subscribe, document-level comments, quotes, and authorId', () => {
  const doc = new Y.Doc();
  const text = doc.getText('content');
  text.insert(0, 'Hello collaborative world');

  let authorName = 'Alice';
  const authorId = 'user-alice-1';
  const comments = new DocumentComments(
    doc,
    () => authorName,
    () => authorId,
  );

  let notifications = 0;
  const unsubscribe = comments.subscribe(() => {
    notifications += 1;
  });

  // Text edits must NOT trigger comment listeners
  text.insert(text.length, '!');
  assert.equal(notifications, 0);

  // Document-level comment (anchor = null)
  const docThreadId = comments.create(null, 'Overall looks great');
  assert.equal(notifications, 1);

  // Anchored comment with quote snapshot
  const anchor = captureCommentAnchor(text, 6, 19);
  const inlineThreadId = comments.create(anchor, 'Check wording', 'collaborative');
  assert.equal(notifications, 2);

  const list = comments.list();
  assert.equal(list.length, 2);
  const docThread = list.find((t) => t.id === docThreadId)!;
  const inlineThread = list.find((t) => t.id === inlineThreadId)!;
  assert.equal(docThread.anchor, null);
  assert.equal(inlineThread.quote, 'collaborative');
  assert.equal(inlineThread.messages[0].authorId, authorId);

  // Rename user: ownership check still succeeds via authorId
  authorName = 'Alice Renamed';
  assert.equal(isOwnCommentMessage(inlineThread.messages[0], authorId), true);
  assert.equal(
    isOwnCommentMessage(inlineThread.messages[0], 'user-bob-2'),
    false,
  );

  // Deleting anchored text falls back to stored quote snapshot
  text.delete(6, 13);
  assert.deepEqual(extractCommentExcerpt(text, inlineThread), {
    text: 'collaborative',
    state: 'deleted',
  });
  assert.deepEqual(extractCommentExcerpt(text, docThread), {
    text: '全文评论',
    state: 'document',
  });

  unsubscribe();
});

test('resolveCommentSegments splits overlapping intervals and assigns tiers accurately', () => {
  const doc = new Y.Doc();
  const text = doc.getText('content');
  text.insert(0, '0123456789abcdefghij');

  const comments = new DocumentComments(
    doc,
    () => 'Tester',
    () => 'tester-1',
  );
  const t1 = comments.create(captureCommentAnchor(text, 2, 10), 'first');
  const t2 = comments.create(captureCommentAnchor(text, 6, 14), 'second');
  const t3 = comments.create(captureCommentAnchor(text, 15, 18), 'resolved one');
  comments.setResolved(t3, true);
  comments.create(null, 'doc-level');

  const threads = comments.list();

  // Without activeThreadId
  const segments = resolveCommentSegments(text, threads);
  assert.deepEqual(
    segments.map(({ start, end, depth, tier }) => ({ start, end, depth, tier })),
    [
      { start: 2, end: 6, depth: 1, tier: 'normal' },
      { start: 6, end: 10, depth: 2, tier: 'overlap' },
      { start: 10, end: 14, depth: 1, tier: 'normal' },
    ],
  );

  // Hit-testing
  assert.deepEqual(findThreadsAtOffset(segments, 1), []);
  assert.deepEqual(findThreadsAtOffset(segments, 3), [t1]);
  assert.deepEqual(findThreadsAtOffset(segments, 7).sort(), [t1, t2].sort());
  assert.deepEqual(findThreadsAtOffset(segments, 12), [t2]);
  assert.deepEqual(findThreadsAtOffset(segments, 14), [t2]);

  // With activeThreadId = t2
  const activeSegments = resolveCommentSegments(text, threads, t2);
  assert.deepEqual(
    activeSegments.map(({ start, end, tier }) => ({ start, end, tier })),
    [
      { start: 2, end: 6, tier: 'normal' },
      { start: 6, end: 10, tier: 'active' },
      { start: 10, end: 14, tier: 'active' },
    ],
  );
});
