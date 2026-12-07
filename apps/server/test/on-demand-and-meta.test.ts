import assert from "node:assert/strict";
import test from "node:test";
import { DocumentComments } from "@formd/shared";
import * as Y from "yjs";
import { buildCommentInboxFromThreads, extractUnresolvedCommentThreads } from "../src/comments";
import { createDocumentService } from "../src/documents";
import { searchDocuments } from "../src/search";
import { createMemoryStore } from "./memory-store";

test("on-demand Y.Doc loading, idle eviction, cold search/inbox, and metadata-only updates", async () => {
  const store = createMemoryStore();
  let getDocumentCalls = 0;
  let upsertCalls = 0;
  let updateMetaCalls = 0;

  const origGetDocument = store.getDocument.bind(store);
  const origUpsertDocument = store.upsertDocument.bind(store);
  const origUpdateDocumentMeta = store.updateDocumentMeta.bind(store);

  store.getDocument = async (id) => {
    getDocumentCalls += 1;

    return origGetDocument(id);
  };

  store.upsertDocument = async (doc) => {
    upsertCalls += 1;

    return origUpsertDocument(doc);
  };

  store.updateDocumentMeta = async (meta) => {
    updateMetaCalls += 1;

    return origUpdateDocumentMeta(meta);
  };

  // Seed a cold document with content and an unresolved comment mentioning Alice.
  const seedDoc = new Y.Doc();
  seedDoc.getText("content").insert(0, "Hello cold search world");
  const comments = new DocumentComments(
    seedDoc,
    () => "Bob",
    () => "thread-1",
  );
  comments.create(null, "Hey @Alice please check this");
  const now = new Date().toISOString();
  const docId = "11111111-1111-4111-8111-111111111111";

  await origUpsertDocument({
    id: docId,
    ownerId: "user-alice",
    title: "Cold Doc",
    excerpt: "Hello cold world",
    contentText: seedDoc.getText("content").toString(),
    folderId: null,
    createdAt: now,
    updatedAt: now,
    state: Y.encodeStateAsUpdate(seedDoc),
  });
  await store.replaceUnresolvedCommentThreads(docId, extractUnresolvedCommentThreads(seedDoc));
  seedDoc.destroy();

  const service = await createDocumentService(
    store,
    { onUpdate: () => {}, onDelete: () => {} },
    undefined,
    { idleEvictMs: 40 },
  );

  try {
    // 1. Startup does not load any Y.Doc.
    assert.equal(getDocumentCalls, 0);

    // 2. Cold search & comment inbox work without loading Y.Doc.
    const hits = await searchDocuments(service, "user-alice", "cold search");
    assert.equal(hits.length, 1);
    assert.equal(hits[0].document.id, docId);
    assert.equal(getDocumentCalls, 0);

    const threads = await service.listCommentInboxThreads("user-alice");
    const inbox = buildCommentInboxFromThreads("Alice", threads);
    assert.equal(inbox.length, 1);
    assert.equal(inbox[0].reason, "mention");
    assert.equal(getDocumentCalls, 0);

    // 3. Updating metadata uses updateDocumentMeta and does NOT rewrite yjs_state.
    const updated = await service.update(docId, "user-alice", { title: "Renamed Cold Doc" });
    assert.equal(updated?.title, "Renamed Cold Doc");
    assert.equal(updateMetaCalls, 1);
    assert.equal(upsertCalls, 0);
    assert.equal(getDocumentCalls, 0);

    // 4. Acquire loads Y.Doc on demand; while held, it stays loaded; after release + idle, it evicts.
    const ydoc1 = await service.acquireYDoc(docId);
    assert.ok(ydoc1);
    assert.equal(ydoc1.getText("content").toString(), "Hello cold search world");
    assert.equal(getDocumentCalls, 1);

    // Re-acquiring while active reuses the in-memory Y.Doc.
    const ydoc2 = await service.acquireYDoc(docId);
    assert.equal(ydoc2, ydoc1);
    assert.equal(getDocumentCalls, 1);

    service.releaseYDoc(docId);
    await new Promise((r) => setTimeout(r, 70));
    // Still 1 ref held, so not evicted yet.
    const ydocStillActive = await service.getYDoc(docId);
    assert.equal(ydocStillActive, ydoc1);
    assert.equal(getDocumentCalls, 1);

    // Release last ref and wait for idle eviction.
    service.releaseYDoc(docId);
    await new Promise((r) => setTimeout(r, 70));

    // Next access reloads from store.
    const ydocReloaded = await service.getYDoc(docId);
    assert.ok(ydocReloaded);
    assert.notEqual(ydocReloaded, ydoc1);
    assert.equal(ydocReloaded.getText("content").toString(), "Hello cold search world");
    assert.equal(getDocumentCalls, 2);
  } finally {
    await service.close();
  }
});
