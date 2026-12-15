import { randomUUID } from "node:crypto";
import * as Y from "yjs";
import {
  normalizeTitle,
  extractDocumentExcerpt,
  type DocumentMeta,
  type DocumentRole,
  type UserDocumentState,
} from "@formd/shared";
import { extractUnresolvedCommentThreads } from "../comments";
import type { WorkspaceEventHub } from "../events";
import { logger } from "../logger";
import { createLocalSync, type DocumentSync } from "../sync";
import {
  HttpError,
  toUserDocumentState,
  type AppStore,
  type ListDocumentsFilter,
  type StoredCommentThreadEntry,
  type StoredDocumentMeta,
} from "../storage/index";
import { createDocumentSharingOps } from "./sharing";
import { createDocumentVersionsOps } from "./versions";

const REMOTE_INSTANCE = Symbol("remote-instance");
const IDLE_EVICT_MS = 30 * 1000;

interface DocumentEvents {
  onUpdate(id: string, update: Uint8Array, origin: unknown): void;
  onDelete(id: string): void;
}

export type ListDocumentsOptions = ListDocumentsFilter;

interface ActiveDoc {
  meta: StoredDocumentMeta;
  ydoc: Y.Doc;
  refs: number;
  lastCommentsSnapshot: string;
  idleTimer?: ReturnType<typeof setTimeout>;
}

function mergeMeta(
  meta: StoredDocumentMeta,
  state?: UserDocumentState,
  role?: DocumentRole,
): DocumentMeta {
  return {
    ...meta,
    ...(state ?? toUserDocumentState(null)),
    ...(role ? { role } : {}),
  };
}

export async function createDocumentService(
  store: AppStore,
  events: DocumentEvents,
  sync: DocumentSync = createLocalSync(),
  options: { idleEvictMs?: number; workspaceEvents?: WorkspaceEventHub } = {},
) {
  const idleEvictMs = options.idleEvictMs ?? IDLE_EVICT_MS;
  const workspaceEvents = options.workspaceEvents;
  const activeDocs = new Map<string, ActiveDoc>();
  const loadingDocs = new Map<string, Promise<ActiveDoc | null>>();
  const pendingSaves = new Map<string, Map<object, (saved: boolean) => void>>();
  let flushTimer: ReturnType<typeof setTimeout> | undefined;
  const pendingWrites = new Map<string, Promise<void>>();
  let closing = false;

  function writeDoc<T>(id: string, operation: () => Promise<T>): Promise<T> {
    const previous = pendingWrites.get(id) ?? Promise.resolve();
    const result = previous.then(operation);
    const tail = result.then(
      () => {},
      () => {},
    );
    pendingWrites.set(id, tail);
    void tail.finally(() => {
      if (pendingWrites.get(id) === tail) pendingWrites.delete(id);
    });

    return result;
  }

  async function save(meta: StoredDocumentMeta, ydoc: Y.Doc) {
    const contentText = ydoc.getText("content").toString();
    meta.excerpt = extractDocumentExcerpt(contentText);
    await store.upsertDocument({
      ...meta,
      contentText,
      state: Y.encodeStateAsUpdate(ydoc),
    });
    const threads = extractUnresolvedCommentThreads(ydoc);
    await store.replaceUnresolvedCommentThreads(meta.id, threads);

    const active = activeDocs.get(meta.id);
    const nextSnapshot = JSON.stringify(threads);

    if (active && active.lastCommentsSnapshot !== nextSnapshot) {
      active.lastCommentsSnapshot = nextSnapshot;

      if (workspaceEvents) {
        const members = await store.listDocumentMembers(meta.id).catch(() => []);
        workspaceEvents.emitToUsers([meta.ownerId, ...members.map((m) => m.userId)], {
          type: "inbox",
        });
      }
    }
  }

  function scheduleIdleEviction(id: string, entry: ActiveDoc) {
    if (closing || entry.refs > 0) return;
    if (entry.idleTimer) clearTimeout(entry.idleTimer);
    entry.idleTimer = setTimeout(() => {
      entry.idleTimer = undefined;

      if (entry.refs > 0 || pendingSaves.has(id)) {
        if (entry.refs === 0 && pendingSaves.has(id)) scheduleIdleEviction(id, entry);

        return;
      }

      if (activeDocs.get(id) === entry) {
        const content = entry.ydoc.getText("content").toString();

        void writeDoc(id, async () => {
          if (activeDocs.get(id) !== entry || entry.refs > 0 || pendingSaves.has(id)) return;
          await versionsOps.flushAutoSnapshot(id, content);
          activeDocs.delete(id);
          entry.ydoc.destroy();
        }).catch((error) => {
          logger.error("idle auto-snapshot failed", { err: error, documentId: id });

          if (activeDocs.get(id) === entry && entry.refs === 0 && !pendingSaves.has(id)) {
            versionsOps.clearAutoSnapshot(id);
            activeDocs.delete(id);
            entry.ydoc.destroy();
          }
        });
      }
    }, idleEvictMs);
    entry.idleTimer.unref();
  }

  function cancelIdleEviction(entry: ActiveDoc) {
    if (entry.idleTimer) {
      clearTimeout(entry.idleTimer);
      entry.idleTimer = undefined;
    }
  }

  function attachEntry(meta: StoredDocumentMeta, ydoc: Y.Doc): ActiveDoc {
    const entry: ActiveDoc = {
      meta,
      ydoc,
      refs: 0,
      lastCommentsSnapshot: JSON.stringify(extractUnresolvedCommentThreads(ydoc)),
    };
    activeDocs.set(meta.id, entry);
    versionsOps.initSnapshotBaseline(meta.id, ydoc.getText("content").toString());
    ydoc.on("update", (update: Uint8Array, origin: unknown) => {
      const current = activeDocs.get(meta.id);
      if (!current) return;
      current.meta.updatedAt = new Date().toISOString();
      events.onUpdate(meta.id, update, origin);
      if (origin !== REMOTE_INSTANCE) sync.publishUpdate(meta.id, update);
      queueSave(meta.id);
    });

    return entry;
  }

  async function ensureLoaded(id: string): Promise<ActiveDoc | null> {
    const existing = activeDocs.get(id);

    if (existing) {
      if (existing.refs === 0) scheduleIdleEviction(id, existing);

      return existing;
    }

    const inflight = loadingDocs.get(id);
    if (inflight) return inflight;

    const promise = (async () => {
      const stored = await store.getDocument(id);
      if (!stored) return null;
      const { state, contentText: _contentText, ...meta } = stored;
      const ydoc = new Y.Doc();
      Y.applyUpdate(ydoc, state);
      const entry = attachEntry(meta, ydoc);
      scheduleIdleEviction(id, entry);

      return entry;
    })().finally(() => {
      loadingDocs.delete(id);
    });

    loadingDocs.set(id, promise);

    return promise;
  }

  async function getMeta(id: string): Promise<StoredDocumentMeta | null> {
    const active = activeDocs.get(id);
    if (active) return active.meta;

    return store.getDocumentMeta(id);
  }

  async function flushDirty() {
    const failures: unknown[] = [];
    const dirtyIds = Array.from(pendingSaves.keys());

    await Promise.all(
      dirtyIds.map((id) =>
        writeDoc(id, async () => {
          const acknowledgements = pendingSaves.get(id);
          if (!acknowledgements) return;
          pendingSaves.delete(id);
          let saved = false;

          try {
            const entry = activeDocs.get(id);

            if (entry) {
              await save(entry.meta, entry.ydoc);
              saved = true;
              await versionsOps.onDocumentSaved(id, entry.ydoc.getText("content").toString());
            }
          } catch (error) {
            queueSave(id);
            failures.push(error);
          }

          for (const reply of acknowledgements.values()) reply(saved);
        }),
      ),
    );

    if (failures.length) throw new AggregateError(failures);
  }

  function scheduleFlush(delay = 100) {
    if (closing || flushTimer) return;
    flushTimer = setTimeout(() => {
      void flushDirty().then(
        () => {
          flushTimer = undefined;
          if (pendingSaves.size) scheduleFlush();
        },
        (error) => {
          flushTimer = undefined;
          logger.error("document_save_failed", { error });
          scheduleFlush(1000);
        },
      );
    }, delay);
  }

  function queueSave(id: string) {
    let batch = pendingSaves.get(id);

    if (!batch) {
      batch = new Map();
      pendingSaves.set(id, batch);
    }

    scheduleFlush();

    return batch;
  }

  function confirmPersistence(
    id: string,
    connection: object,
    reply: (saved: boolean) => void,
    userId?: string | null,
  ) {
    if (!activeDocs.has(id)) return;
    if (userId) versionsOps.noteEditor(id, userId);
    queueSave(id).set(connection, reply);
  }

  sync.subscribe({
    onUpdate(id, update) {
      const entry = activeDocs.get(id);
      if (entry) Y.applyUpdate(entry.ydoc, update, REMOTE_INSTANCE);
    },
    onDelete(id) {
      const entry = activeDocs.get(id);
      if (!entry) return;
      cancelIdleEviction(entry);
      pendingSaves.delete(id);
      versionsOps.clearAutoSnapshot(id);
      activeDocs.delete(id);
      events.onDelete(id);
      entry.ydoc.destroy();
    },
  });

  async function add(
    ownerId: string,
    title: string,
    content: string,
    folderId: string | null,
  ): Promise<DocumentMeta> {
    const now = new Date().toISOString();
    const meta: StoredDocumentMeta = {
      id: randomUUID(),
      ownerId,
      title: normalizeTitle(title),
      excerpt: extractDocumentExcerpt(content),
      folderId,
      createdAt: now,
      updatedAt: now,
    };
    const ydoc = new Y.Doc();
    ydoc.getText("content").insert(0, content);

    try {
      await save(meta, ydoc);
    } catch (error) {
      ydoc.destroy();
      throw error;
    }

    const entry = attachEntry(meta, ydoc);
    scheduleIdleEviction(meta.id, entry);

    return mergeMeta(meta, undefined, "owner");
  }

  async function resolveRole(id: string, userId: string): Promise<DocumentRole | null> {
    const meta = await getMeta(id);
    if (!meta) return null;
    if (meta.ownerId === userId) return "owner";

    return store.getDocumentMemberRole(id, userId);
  }

  async function resolveAccess(
    id: string,
    actor: { userId?: string; shareToken?: string },
  ): Promise<DocumentRole | null> {
    const meta = await getMeta(id);
    if (!meta) return null;

    if (actor.userId) {
      if (meta.ownerId === actor.userId) return "owner";
      const role = await store.getDocumentMemberRole(id, actor.userId);
      if (role) return role;
    }

    if (actor.shareToken) {
      const share = await store.findPublicShareByToken(actor.shareToken);
      if (share && share.documentId === id) return share.role;
    }

    return null;
  }

  function update(
    id: string,
    userId: string,
    changes: Partial<Pick<StoredDocumentMeta, "title" | "folderId">>,
  ) {
    return writeDoc(id, async () => {
      const meta = await getMeta(id);
      if (!meta) return undefined;
      const role = await resolveRole(id, userId);
      if (!role || role === "viewer") throw new HttpError("无权修改此文档", 403);

      if (changes.folderId !== undefined && role !== "owner") {
        throw new HttpError("只有文档所有者可以移动文档目录", 403);
      }

      const renamed: StoredDocumentMeta = {
        ...meta,
        ...changes,
        title: changes.title === undefined ? meta.title : normalizeTitle(changes.title),
        updatedAt: new Date().toISOString(),
      };
      await store.updateDocumentMeta(renamed);
      const active = activeDocs.get(id);

      if (active) {
        active.meta.title = renamed.title;
        active.meta.folderId = renamed.folderId;
        if (renamed.updatedAt > active.meta.updatedAt) active.meta.updatedAt = renamed.updatedAt;
      }

      const state = await store.getUserDocumentState(userId, id);

      return mergeMeta(active?.meta ?? renamed, state, role);
    });
  }

  function remove(id: string, userId: string) {
    return writeDoc(id, async () => {
      const meta = await getMeta(id);
      if (!meta) return false;
      if (meta.ownerId !== userId) throw new HttpError("无权删除此文档", 403);
      await store.deleteDocument(id);
      pendingSaves.delete(id);
      versionsOps.clearAutoSnapshot(id);
      const entry = activeDocs.get(id);

      if (entry) {
        cancelIdleEviction(entry);
        activeDocs.delete(id);
        entry.ydoc.destroy();
      }

      events.onDelete(id);
      sync.publishDelete(id);

      return true;
    });
  }

  async function list(userId: string, options: ListDocumentsOptions = {}): Promise<DocumentMeta[]> {
    const items = await store.listDocumentsForUser(userId, options);
    if (activeDocs.size === 0) return items;

    let changed = false;

    for (const item of items) {
      const active = activeDocs.get(item.id);

      if (active) {
        item.excerpt = active.meta.excerpt;

        if (active.meta.updatedAt > item.updatedAt) {
          item.updatedAt = active.meta.updatedAt;
          changed = true;
        }
      }
    }

    if (changed) {
      items.sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;

        if (a.pinnedAt && b.pinnedAt && a.pinnedAt !== b.pinnedAt) {
          return b.pinnedAt.localeCompare(a.pinnedAt);
        }

        return b.updatedAt.localeCompare(a.updatedAt);
      });
    }

    return items;
  }

  async function searchCandidates(
    userId: string,
    terms: string[],
    options: ListDocumentsOptions = {},
  ): Promise<Array<{ meta: DocumentMeta; contentText: string }>> {
    const persisted = await store.searchDocumentsForUser(userId, terms, options);
    const byId = new Map(persisted.map((item) => [item.meta.id, item]));

    // Overlay live in-memory content for active documents with unsaved edits.
    if (activeDocs.size > 0) {
      const accessible = await store.listDocumentsForUser(userId, options);
      const accessibleById = new Map(accessible.map((doc) => [doc.id, doc]));

      for (const [id, entry] of activeDocs) {
        const meta = accessibleById.get(id);
        if (!meta) continue;
        const liveContent = entry.ydoc.getText("content").toString();
        const titleLower = meta.title.toLowerCase();
        const contentLower = liveContent.toLowerCase();

        if (terms.every((term) => titleLower.includes(term) || contentLower.includes(term))) {
          byId.set(id, { meta, contentText: liveContent });
        } else {
          byId.delete(id);
        }
      }
    }

    return [...byId.values()];
  }

  async function listCommentInboxThreads(userId: string): Promise<StoredCommentThreadEntry[]> {
    const persisted = await store.listUnresolvedCommentThreadsForUser(userId);
    if (activeDocs.size === 0) return persisted;

    const filtered = persisted.filter((entry) => !activeDocs.has(entry.documentId));
    const accessible = await store.listDocumentsForUser(userId);
    const accessibleById = new Map(accessible.map((doc) => [doc.id, doc]));

    for (const [id, entry] of activeDocs) {
      const meta = accessibleById.get(id);
      if (!meta) continue;

      for (const thread of extractUnresolvedCommentThreads(entry.ydoc)) {
        filtered.push({
          documentId: id,
          documentTitle: meta.title,
          thread,
        });
      }
    }

    return filtered;
  }

  async function setUserState(
    userId: string,
    documentId: string,
    changes: { pinned?: boolean; favorited?: boolean },
  ): Promise<DocumentMeta | undefined> {
    const meta = await getMeta(documentId);
    if (!meta) return undefined;
    const role = await resolveRole(documentId, userId);
    if (!role) throw new HttpError("无权访问此文档", 403);
    const state = await store.setUserDocumentState(userId, documentId, changes);

    return mergeMeta(meta, state, role);
  }

  async function getYDoc(id: string): Promise<Y.Doc | undefined> {
    return (await ensureLoaded(id))?.ydoc;
  }

  async function acquireYDoc(id: string): Promise<Y.Doc | undefined> {
    const entry = await ensureLoaded(id);
    if (!entry) return undefined;
    entry.refs += 1;
    cancelIdleEviction(entry);

    return entry.ydoc;
  }

  function releaseYDoc(id: string) {
    const entry = activeDocs.get(id);
    if (!entry) return;
    entry.refs = Math.max(0, entry.refs - 1);
    if (entry.refs === 0) scheduleIdleEviction(id, entry);
  }

  const sharingOps = createDocumentSharingOps({ store, getMeta, getYDoc, resolveRole });
  const versionsOps = createDocumentVersionsOps({
    store,
    ensureLoaded,
    resolveRole,
    writeDoc,
    save,
    mergeMeta,
  });

  return {
    list,
    searchCandidates,
    listCommentInboxThreads,
    has: async (id: string) => (await getMeta(id)) !== null,
    getYDoc,
    acquireYDoc,
    releaseYDoc,
    resolveRole,
    resolveAccess,
    create: (ownerId: string, title: string, content: string, folderId: string | null) =>
      add(ownerId, title, content, folderId),
    update,
    setUserState,
    remove,
    ...sharingOps,
    ...versionsOps,
    listFolders: (ownerId: string) => store.listFolders(ownerId),
    createFolder: (ownerId: string, name: string, parentId: string | null) => {
      const now = new Date().toISOString();

      return store.createFolder({
        id: randomUUID(),
        ownerId,
        name,
        parentId,
        createdAt: now,
        updatedAt: now,
      });
    },
    updateFolder: (
      id: string,
      ownerId: string,
      changes: { name?: string; parentId?: string | null },
    ) => store.updateFolder(id, ownerId, changes),
    deleteFolder: async (id: string, ownerId: string) => {
      const parentId = await store.deleteFolder(id, ownerId);

      for (const entry of activeDocs.values()) {
        if (entry.meta.folderId === id) entry.meta.folderId = parentId;
      }

      return parentId;
    },
    confirmPersistence,
    async close() {
      closing = true;
      clearTimeout(flushTimer);

      try {
        await flushDirty();
        await Promise.allSettled(pendingWrites.values());
      } finally {
        for (const entry of activeDocs.values()) {
          cancelIdleEviction(entry);
          entry.ydoc.destroy();
        }

        versionsOps.clearAllAutoSnapshots();
        activeDocs.clear();
        await sync.close();
        await store.close();
      }
    },
  };
}

export type DocumentService = Pick<
  Awaited<ReturnType<typeof createDocumentService>>,
  | "list"
  | "searchCandidates"
  | "listCommentInboxThreads"
  | "has"
  | "getYDoc"
  | "acquireYDoc"
  | "releaseYDoc"
  | "resolveRole"
  | "resolveAccess"
  | "create"
  | "update"
  | "setUserState"
  | "remove"
  | "listMembers"
  | "addMember"
  | "updateMemberRole"
  | "removeMember"
  | "getPublicShare"
  | "setPublicShare"
  | "resetPublicShare"
  | "getSharedDocument"
  | "listVersions"
  | "createVersion"
  | "getVersion"
  | "restoreVersion"
  | "listFolders"
  | "createFolder"
  | "updateFolder"
  | "deleteFolder"
>;
