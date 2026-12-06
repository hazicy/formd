import { randomUUID } from "node:crypto";
import * as Y from "yjs";
import {
  normalizeTitle,
  type DocumentMeta,
  type DocumentRole,
  type UserDocumentState,
} from "@formd/shared";
import { createLocalSync, type DocumentSync } from "../sync";
import {
  HttpError,
  toUserDocumentState,
  type AppStore,
  type StoredDocumentMeta,
} from "../storage/index";
import { createDocumentSharingOps } from "./sharing";
import { createDocumentVersionsOps } from "./versions";

const REMOTE_INSTANCE = Symbol("remote-instance");
const AUTO_SNAPSHOT_INTERVAL_MS = 10 * 60 * 1000;
const MAX_AUTO_VERSIONS = 50;

interface DocumentEvents {
  onUpdate(id: string, update: Uint8Array, origin: unknown): void;
  onDelete(id: string): void;
}

export interface ListDocumentsOptions {
  pinned?: boolean;
  favorited?: boolean;
  folderId?: string | null;
  scope?: "all" | "owned" | "shared";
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
  const lastAutoSnapshot = new Map<string, { at: number; content: string }>();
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

    for (const id of Array.from(pendingSaves.keys())) {
      const acknowledgements = pendingSaves.get(id)!;
      pendingSaves.delete(id);
      let saved = false;

      try {
        const meta = metas.get(id)!;
        const ydoc = ydocs.get(id)!;
        await save(meta, ydoc);
        saved = true;
        const content = ydoc.getText("content").toString();
        const nowMs = Date.now();
        const prev = lastAutoSnapshot.get(id);

        if (!prev) {
          lastAutoSnapshot.set(id, { at: nowMs, content });
        } else if (nowMs - prev.at >= AUTO_SNAPSHOT_INTERVAL_MS && prev.content !== content) {
          await versionsOps.recordVersion(id, "auto", null, null);
          await store.pruneAutoVersions(id, MAX_AUTO_VERSIONS);
          lastAutoSnapshot.set(id, { at: nowMs, content });
        }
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
          console.error("Formd: 保存文档失败", error);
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

  function confirmPersistence(id: string, connection: object, reply: (saved: boolean) => void) {
    if (!metas.has(id)) return;
    queueSave(id).set(connection, reply);
  }

  function attach(id: string, ydoc: Y.Doc) {
    ydocs.set(id, ydoc);
    ydoc.on("update", (update: Uint8Array, origin: unknown) => {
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
    ydoc.getText("content").insert(0, content);

    try {
      await save(meta, ydoc);
    } catch (error) {
      ydoc.destroy();
      throw error;
    }

    metas.set(meta.id, meta);
    attach(meta.id, ydoc);

    return mergeMeta(meta, undefined, "owner");
  }

  async function resolveRole(id: string, userId: string): Promise<DocumentRole | null> {
    const meta = metas.get(id);
    if (!meta) return null;
    if (meta.ownerId === userId) return "owner";

    return store.getDocumentMemberRole(id, userId);
  }

  async function resolveAccess(
    id: string,
    actor: { userId?: string; shareToken?: string },
  ): Promise<DocumentRole | null> {
    if (!metas.has(id)) return null;

    if (actor.userId) {
      const role = await resolveRole(id, actor.userId);
      if (role) return role;
    }

    if (actor.shareToken) {
      const link = await store.findActiveShareLinkByToken(actor.shareToken);
      if (link && link.documentId === id) return link.role;
    }

    return null;
  }

  function update(
    id: string,
    userId: string,
    changes: Partial<Pick<StoredDocumentMeta, "title" | "folderId">>,
  ) {
    return write(async () => {
      const meta = metas.get(id);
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
      await save(renamed, ydocs.get(id)!);
      meta.title = renamed.title;
      meta.folderId = renamed.folderId;
      if (renamed.updatedAt > meta.updatedAt) meta.updatedAt = renamed.updatedAt;
      const state = await store.getUserDocumentState(userId, id);

      return mergeMeta(meta, state, role);
    });
  }

  function remove(id: string, userId: string) {
    return write(async () => {
      const meta = metas.get(id);
      if (!meta) return false;
      if (meta.ownerId !== userId) throw new HttpError("无权删除此文档", 403);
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

  async function list(userId: string, options: ListDocumentsOptions = {}): Promise<DocumentMeta[]> {
    const [states, memberships] = await Promise.all([
      store.listUserDocumentStates(userId),
      store.listUserMemberships(userId),
    ]);
    const scope = options.scope ?? "all";
    const items: DocumentMeta[] = [];

    for (const meta of metas.values()) {
      const isOwner = meta.ownerId === userId;
      const memberRole = isOwner ? "owner" : memberships.get(meta.id);
      if (!memberRole) continue;
      if (scope === "owned" && !isOwner) continue;
      if (scope === "shared" && isOwner) continue;

      if (options.folderId !== undefined) {
        if (!isOwner || meta.folderId !== options.folderId) continue;
      }

      const doc = mergeMeta(meta, states.get(meta.id), memberRole);

      if (options.pinned !== undefined && doc.isPinned !== options.pinned) {
        continue;
      }

      if (options.favorited !== undefined && doc.isFavorited !== options.favorited) {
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
    const role = await resolveRole(documentId, userId);
    if (!role) throw new HttpError("无权访问此文档", 403);
    const state = await store.setUserDocumentState(userId, documentId, changes);

    return mergeMeta(meta, state, role);
  }

  async function entriesForUser(userId: string): Promise<[StoredDocumentMeta, Y.Doc][]> {
    const memberships = await store.listUserMemberships(userId);
    const result: [StoredDocumentMeta, Y.Doc][] = [];

    for (const [id, meta] of metas) {
      if (meta.ownerId !== userId && !memberships.has(id)) continue;
      const ydoc = ydocs.get(id);
      if (ydoc) result.push([meta, ydoc]);
    }

    return result;
  }

  const sharingOps = createDocumentSharingOps({ store, metas, ydocs, resolveRole });
  const versionsOps = createDocumentVersionsOps({
    store,
    metas,
    ydocs,
    lastAutoSnapshot,
    resolveRole,
    write,
    save,
    mergeMeta,
  });

  return {
    entriesForUser,
    list,
    has: (id: string) => metas.has(id),
    getYDoc: (id: string) => ydocs.get(id),
    resolveRole,
    resolveAccess,
    create: (ownerId: string, title: string, content: string, folderId: string | null) =>
      write(() => add(ownerId, title, content, folderId)),
    update,
    setUserState,
    remove,
    ...sharingOps,
    ...versionsOps,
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
  | "list"
  | "has"
  | "getYDoc"
  | "resolveRole"
  | "resolveAccess"
  | "create"
  | "update"
  | "setUserState"
  | "remove"
  | "entriesForUser"
  | "listMembers"
  | "addMember"
  | "updateMemberRole"
  | "removeMember"
  | "listShareLinks"
  | "createShareLink"
  | "revokeShareLink"
  | "getSharedDocument"
  | "listVersions"
  | "createVersion"
  | "getVersion"
  | "restoreVersion"
  | "deleteFolder"
>;
