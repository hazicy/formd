import { randomUUID } from 'node:crypto';
import * as Y from 'yjs';
import { normalizeTitle, type DocumentMeta } from '@formd/shared';
import { createLocalSync, type DocumentSync } from './sync.js';
import type { DocumentStore } from './storage/index.js';

const REMOTE_INSTANCE = Symbol('remote-instance');

interface DocumentEvents {
  onUpdate(id: string, update: Uint8Array, origin: unknown): void;
  onDelete(id: string): void;
}

export async function createDocumentService(
  store: DocumentStore,
  events: DocumentEvents,
  sync: DocumentSync = createLocalSync(),
) {
  const stored = await store.load();
  const metas = new Map<string, DocumentMeta>();
  const docs = new Map<string, Y.Doc>();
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
  function save(meta: DocumentMeta, doc: Y.Doc) {
    return store.upsert({
      ...meta,
      state: Y.encodeStateAsUpdate(doc),
    });
  }
  async function flushDirty() {
    const failures: unknown[] = [];
    for (const id of [...pendingSaves.keys()]) {
      const acknowledgements = pendingSaves.get(id)!;
      // Edits received during this write belong to a new snapshot.
      pendingSaves.delete(id);
      let saved = false;
      try {
        await save(metas.get(id)!, docs.get(id)!);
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
  function attach(id: string, doc: Y.Doc) {
    docs.set(id, doc);
    doc.on('update', (update: Uint8Array, origin: unknown) => {
      const meta = metas.get(id);
      if (!meta) return;
      meta.updatedAt = new Date().toISOString();
      events.onUpdate(id, update, origin);
      if (origin !== REMOTE_INSTANCE) sync.publishUpdate(id, update);
      queueSave(id);
    });
  }
  for (const { state, ...meta } of stored) {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, state);
    metas.set(meta.id, meta);
    attach(meta.id, doc);
  }
  sync.subscribe({
    onUpdate(id, update) {
      const doc = docs.get(id);
      if (doc) Y.applyUpdate(doc, update, REMOTE_INSTANCE);
    },
    onDelete(id) {
      if (!metas.has(id)) return;
      pendingSaves.delete(id);
      metas.delete(id);
      events.onDelete(id);
      docs.get(id)?.destroy();
      docs.delete(id);
    },
  });
  async function add(title: string, content: string, folderId: string | null) {
    const now = new Date().toISOString();
    const meta: DocumentMeta = {
      id: randomUUID(),
      title: normalizeTitle(title),
      folderId,
      createdAt: now,
      updatedAt: now,
    };
    const doc = new Y.Doc();
    doc.getText('content').insert(0, content);
    try {
      await save(meta, doc);
    } catch (error) {
      doc.destroy();
      throw error;
    }
    metas.set(meta.id, meta);
    attach(meta.id, doc);
    return meta;
  }
  function update(
    id: string,
    changes: Partial<Pick<DocumentMeta, 'title' | 'folderId'>>,
  ) {
    return write(async () => {
      const meta = metas.get(id);
      if (!meta) return undefined;
      const renamed = {
        ...meta,
        ...changes,
        title:
          changes.title === undefined
            ? meta.title
            : normalizeTitle(changes.title),
        updatedAt: new Date().toISOString(),
      };
      await save(renamed, docs.get(id)!);
      meta.title = renamed.title;
      meta.folderId = renamed.folderId;
      if (renamed.updatedAt > meta.updatedAt)
        meta.updatedAt = renamed.updatedAt;
      return meta;
    });
  }
  function remove(id: string) {
    return write(async () => {
      if (!metas.has(id)) return false;
      await store.delete(id);
      pendingSaves.delete(id);
      metas.delete(id);
      events.onDelete(id);
      sync.publishDelete(id);
      docs.get(id)?.destroy();
      docs.delete(id);
      return true;
    });
  }
  return {
    entries: (): Iterable<[DocumentMeta, Y.Doc]> =>
      [...metas].flatMap(([id, meta]) => {
        const doc = docs.get(id);
        return doc ? [[meta, doc] as [DocumentMeta, Y.Doc]] : [];
      }),
    list: () =>
      [...metas.values()].sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      ),
    has: (id: string) => metas.has(id),
    getDoc: (id: string) => docs.get(id),
    create: (title: string, content: string, folderId: string | null) =>
      write(() => add(title, content, folderId)),
    update,
    remove,
    deleteFolder: (id: string) =>
      write(async () => {
        const parentId = await store.deleteFolder(id);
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
        for (const doc of docs.values()) doc.destroy();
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
  | 'getDoc'
  | 'create'
  | 'update'
  | 'remove'
  | 'entries'
  | 'deleteFolder'
>;
