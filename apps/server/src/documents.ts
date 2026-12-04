import { randomUUID } from 'node:crypto';
import * as Y from 'yjs';
import {
  normalizeTitle,
  type DocumentMeta,
  type UserDocumentState,
} from '@formd/shared';
import { createLocalSync, type DocumentSync } from './sync.js';
import {
  StorageConflict,
  toUserDocumentState,
  type AppStore,
  type StoredDocumentMeta,
} from './storage/index.js';

const REMOTE_INSTANCE = Symbol('remote-instance');

interface DocumentEvents {
  onUpdate(id: string, update: Uint8Array, origin: unknown): void;
  onDelete(id: string): void;
}

export interface ListDocumentsOptions {
  pinned?: boolean;
  favorited?: boolean;
  folderId?: string | null;
}

function mergeMeta(
  meta: StoredDocumentMeta,
  state?: UserDocumentState,
): DocumentMeta {
  return {
    ...meta,
    ...(state ?? toUserDocumentState(null)),
  };
}

function compareDocumentMeta(a: DocumentMeta, b: DocumentMeta): number {
  if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
  if (a.pinnedAt && b.pinnedAt && a.pinnedAt !== b.pinnedAt) {
    return b.pinnedAt.localeCompare(a.pinnedAt);
  }
  return b.updatedAt.localeCompare(a.updatedAt);
}

export async function createDocumentService(
  store: AppStore,
  events: DocumentEvents,
  sync: DocumentSync = createLocalSync(),
) {
  const stored = await store.loadDocuments();
  const metas = new Map<string, StoredDocumentMeta>();
  const ydocs = new Map<string, Y.Doc>();
  const pendingSaves = new Map<string, Map<object, (saved: boolean) => void>>();
  let flushTimer: ReturnType<typeof setTimeout> | undefined;
  let pendingWrite = Promise.resolve();
  let closing = false;

  function write<T>(operation: () => Promise<T>) {
    const result = pendingWrite.then(operation);
    pendingWrite = result.then(
      () => {},
      () => {},
    );
    return result;
  }

  function save(meta: StoredDocumentMeta, ydoc: Y.Doc) {
    return store.upsertDocument({
      ...meta,
      state: Y.encodeStateAsUpdate(ydoc),
    });
  }

  async function flushDirty() {
    const failures: unknown[] = [];
    for (const id of [...pendingSaves.keys()]) {
      const acknowledgements = pendingSaves.get(id)!;
      pendingSaves.delete(id);
      let saved = false;
      try {
        await save(metas.get(id)!, ydocs.get(id)!);
        saved = true;
      } catch (error) {
        queueSave(id);
        failures.push(error);
      }
      for (const reply of acknowledgements.values()) reply(saved);
    }
    if (failures.length) throw new AggregateError(failures);
  }

  function scheduleFlush(delay = 100) {
    if (closing || flushTimer) return;
    flushTimer = setTimeout(() => {
      void write(flushDirty).then(
        () => {
          flushTimer = undefined;
          if (pendingSaves.size) scheduleFlush();
        },
        (error) => {
          flushTimer = undefined;
          console.error('Formd: 保存文档失败', error);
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
  ) {
    if (!metas.has(id)) return;
    queueSave(id).set(connection, reply);
  }

  function attach(id: string, ydoc: Y.Doc) {
    ydocs.set(id, ydoc);
    ydoc.on('update', (update: Uint8Array, origin: unknown) => {
      const meta = metas.get(id);
      if (!meta) return;
      meta.updatedAt = new Date().toISOString();
      events.onUpdate(id, update, origin);
      if (origin !== REMOTE_INSTANCE) sync.publishUpdate(id, update);
      queueSave(id);
    });
  }

  for (const { state, ...meta } of stored) {
    const ydoc = new Y.Doc();
    Y.applyUpdate(ydoc, state);
    metas.set(meta.id, meta);
    attach(meta.id, ydoc);
  }

  sync.subscribe({
    onUpdate(id, update) {
      const ydoc = ydocs.get(id);
      if (ydoc) Y.applyUpdate(ydoc, update, REMOTE_INSTANCE);
    },
    onDelete(id) {
      if (!metas.has(id)) return;
      pendingSaves.delete(id);
      metas.delete(id);
      events.onDelete(id);
      ydocs.get(id)?.destroy();
      ydocs.delete(id);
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
      folderId,
      createdAt: now,
      updatedAt: now,
    };
    const ydoc = new Y.Doc();
    ydoc.getText('content').insert(0, content);
    try {
      await save(meta, ydoc);
    } catch (error) {
      ydoc.destroy();
      throw error;
    }
    metas.set(meta.id, meta);
    attach(meta.id, ydoc);
    return mergeMeta(meta);
  }

  function update(
    id: string,
    userId: string,
    changes: Partial<Pick<StoredDocumentMeta, 'title' | 'folderId'>>,
  ) {
    return write(async () => {
      const meta = metas.get(id);
      if (!meta) return undefined;
      if (meta.ownerId !== userId)
        throw new StorageConflict('无权修改此文档', 403);
      const renamed: StoredDocumentMeta = {
        ...meta,
        ...changes,
        title:
          changes.title === undefined
            ? meta.title
            : normalizeTitle(changes.title),
        updatedAt: new Date().toISOString(),
      };
      await save(renamed, ydocs.get(id)!);
      meta.title = renamed.title;
      meta.folderId = renamed.folderId;
      if (renamed.updatedAt > meta.updatedAt)
        meta.updatedAt = renamed.updatedAt;
      const state = await store.getUserDocumentState(userId, id);
      return mergeMeta(meta, state);
    });
  }

  function remove(id: string, userId: string) {
    return write(async () => {
      const meta = metas.get(id);
      if (!meta) return false;
      if (meta.ownerId !== userId)
        throw new StorageConflict('无权删除此文档', 403);
      await store.deleteDocument(id);
      pendingSaves.delete(id);
      metas.delete(id);
      events.onDelete(id);
      sync.publishDelete(id);
      ydocs.get(id)?.destroy();
      ydocs.delete(id);
      return true;
    });
  }

  async function list(
    userId: string,
    options: ListDocumentsOptions = {},
  ): Promise<DocumentMeta[]> {
    const states = await store.listUserDocumentStates(userId);
    const items: DocumentMeta[] = [];
    for (const meta of metas.values()) {
      if (
        options.folderId !== undefined &&
        meta.folderId !== options.folderId
      ) {
        continue;
      }
      const doc = mergeMeta(meta, states.get(meta.id));
      if (options.pinned !== undefined && doc.isPinned !== options.pinned) {
        continue;
      }
      if (
        options.favorited !== undefined &&
        doc.isFavorited !== options.favorited
      ) {
        continue;
      }
      items.push(doc);
    }
    return items.sort(compareDocumentMeta);
  }

  async function setUserState(
    userId: string,
    documentId: string,
    changes: { pinned?: boolean; favorited?: boolean },
  ): Promise<DocumentMeta | undefined> {
    const meta = metas.get(documentId);
    if (!meta) return undefined;
    const state = await store.setUserDocumentState(userId, documentId, changes);
    return mergeMeta(meta, state);
  }

  return {
    entries: (): Iterable<[StoredDocumentMeta, Y.Doc]> =>
      [...metas].flatMap(([id, meta]) => {
        const ydoc = ydocs.get(id);
        return ydoc ? [[meta, ydoc] as [StoredDocumentMeta, Y.Doc]] : [];
      }),
    list,
    has: (id: string) => metas.has(id),
    getYDoc: (id: string) => ydocs.get(id),
    create: (
      ownerId: string,
      title: string,
      content: string,
      folderId: string | null,
    ) => write(() => add(ownerId, title, content, folderId)),
    update,
    setUserState,
    remove,
    deleteFolder: (id: string, ownerId: string) =>
      write(async () => {
        const parentId = await store.deleteFolder(id, ownerId);
        for (const meta of metas.values()) {
          if (meta.folderId === id) meta.folderId = parentId;
        }
        return parentId;
      }),
    confirmPersistence,
    async close() {
      closing = true;
      clearTimeout(flushTimer);
      try {
        await write(flushDirty);
      } finally {
        for (const ydoc of ydocs.values()) ydoc.destroy();
        await sync.close();
        await store.close();
      }
    },
  };
}

export type DocumentService = Pick<
  Awaited<ReturnType<typeof createDocumentService>>,
  | 'list'
  | 'has'
  | 'getYDoc'
  | 'create'
  | 'update'
  | 'setUserState'
  | 'remove'
  | 'entries'
  | 'deleteFolder'
>;
