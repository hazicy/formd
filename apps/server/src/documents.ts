import { randomBytes, randomUUID } from "node:crypto";
import * as Y from "yjs";
import {
  normalizeTitle,
  type CollaboratorRole,
  type DocumentMember,
  type DocumentMeta,
  type DocumentRole,
  type DocumentShareLink,
  type DocumentVersionDetail,
  type DocumentVersionMeta,
  type SharedDocumentView,
  type UserDocumentState,
  type VersionSource,
} from "@formd/shared";
import { createLocalSync, type DocumentSync } from "./sync.js";
import {
  StorageConflict,
  toUserDocumentState,
  type AppStore,
  type StoredDocumentMeta,
} from "./storage/index.js";

const REMOTE_INSTANCE = Symbol("remote-instance");
const AUTO_SNAPSHOT_INTERVAL_MS = 10 * 60 * 1000;
const MAX_AUTO_VERSIONS = 50;

function decodeStateContent(state: Uint8Array): string {
  const temp = new Y.Doc();
  try {
    Y.applyUpdate(temp, state);
    return temp.getText("content").toString();
  } finally {
    temp.destroy();
  }
}

function applyTextDiff(text: Y.Text, next: string) {
  const current = text.toString();
  if (current === next) return;
  let start = 0;
  while (start < current.length && start < next.length && current[start] === next[start]) start++;
  let end = 0;
  while (
    end < current.length - start &&
    end < next.length - start &&
    current[current.length - end - 1] === next[next.length - end - 1]
  ) {
    end++;
  }
  const deleteLen = current.length - start - end;
  const insertStr = next.slice(start, next.length - end);
  if (deleteLen > 0) text.delete(start, deleteLen);
  if (insertStr.length > 0) text.insert(start, insertStr);
}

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
          await recordVersion(id, "auto", null, null);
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
      if (!role || role === "viewer") throw new StorageConflict("无权修改此文档", 403);
      if (changes.folderId !== undefined && role !== "owner") {
        throw new StorageConflict("只有文档所有者可以移动文档目录", 403);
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
      if (meta.ownerId !== userId) throw new StorageConflict("无权删除此文档", 403);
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
    if (!role) throw new StorageConflict("无权访问此文档", 403);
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

  async function listMembers(documentId: string, userId: string): Promise<DocumentMember[]> {
    const meta = metas.get(documentId);
    if (!meta) throw new StorageConflict("文档不存在", 404);
    const role = await resolveRole(documentId, userId);
    if (!role) throw new StorageConflict("无权访问此文档", 403);
    const [owner, collaborators] = await Promise.all([
      store.findUserById(meta.ownerId),
      store.listDocumentMembers(documentId),
    ]);
    const list: DocumentMember[] = [];
    if (owner) {
      list.push({
        documentId,
        userId: owner.id,
        email: owner.email,
        name: owner.name,
        avatarColor: owner.avatarColor ?? null,
        role: "owner",
        createdAt: meta.createdAt,
        updatedAt: meta.updatedAt,
      });
    }
    list.push(...collaborators);
    return list;
  }

  async function addMember(
    documentId: string,
    actorId: string,
    email: string,
    role: CollaboratorRole,
  ): Promise<DocumentMember> {
    const meta = metas.get(documentId);
    if (!meta) throw new StorageConflict("文档不存在", 404);
    if (meta.ownerId !== actorId) throw new StorageConflict("只有文档所有者可以管理协作者", 403);
    const target = await store.findUserByEmail(email);
    if (!target) throw new StorageConflict("未找到该邮箱对应的注册用户", 404);
    if (target.id === meta.ownerId) throw new StorageConflict("文档所有者无需添加为协作者", 409);
    return store.upsertDocumentMember({
      documentId,
      userId: target.id,
      role,
      invitedBy: actorId,
    });
  }

  async function updateMemberRole(
    documentId: string,
    actorId: string,
    targetUserId: string,
    role: CollaboratorRole,
  ): Promise<DocumentMember> {
    const meta = metas.get(documentId);
    if (!meta) throw new StorageConflict("文档不存在", 404);
    if (meta.ownerId !== actorId) throw new StorageConflict("只有文档所有者可以管理协作者", 403);
    if (targetUserId === meta.ownerId) throw new StorageConflict("不能修改文档所有者的角色", 409);
    const existing = await store.getDocumentMemberRole(documentId, targetUserId);
    if (!existing) throw new StorageConflict("协作者不存在", 404);
    return store.upsertDocumentMember({
      documentId,
      userId: targetUserId,
      role,
      invitedBy: actorId,
    });
  }

  async function removeMember(
    documentId: string,
    actorId: string,
    targetUserId: string,
  ): Promise<boolean> {
    const meta = metas.get(documentId);
    if (!meta) throw new StorageConflict("文档不存在", 404);
    if (targetUserId === meta.ownerId) throw new StorageConflict("不能移除文档所有者", 409);
    if (meta.ownerId !== actorId && actorId !== targetUserId) {
      throw new StorageConflict("无权移除此协作者", 403);
    }
    return store.removeDocumentMember(documentId, targetUserId);
  }

  async function listShareLinks(documentId: string, actorId: string): Promise<DocumentShareLink[]> {
    const meta = metas.get(documentId);
    if (!meta) throw new StorageConflict("文档不存在", 404);
    if (meta.ownerId !== actorId) throw new StorageConflict("只有文档所有者可以管理分享链接", 403);
    return store.listShareLinks(documentId);
  }

  async function createShareLink(
    documentId: string,
    actorId: string,
    expiresAt: string | null = null,
  ): Promise<DocumentShareLink> {
    const meta = metas.get(documentId);
    if (!meta) throw new StorageConflict("文档不存在", 404);
    if (meta.ownerId !== actorId) throw new StorageConflict("只有文档所有者可以创建分享链接", 403);
    const link: DocumentShareLink = {
      id: randomUUID(),
      documentId,
      token: randomBytes(24).toString("base64url"),
      role: "viewer",
      createdBy: actorId,
      expiresAt,
      revokedAt: null,
      createdAt: new Date().toISOString(),
    };
    return store.createShareLink(link);
  }

  async function revokeShareLink(
    documentId: string,
    actorId: string,
    linkId: string,
  ): Promise<{ revoked: boolean; token?: string }> {
    const meta = metas.get(documentId);
    if (!meta) throw new StorageConflict("文档不存在", 404);
    if (meta.ownerId !== actorId) throw new StorageConflict("只有文档所有者可以吊销分享链接", 403);
    const links = await store.listShareLinks(documentId);
    const target = links.find((l) => l.id === linkId);
    const revoked = await store.revokeShareLink(documentId, linkId);
    return { revoked, token: target?.token };
  }

  async function getSharedDocument(token: string): Promise<SharedDocumentView | null> {
    const link = await store.findActiveShareLinkByToken(token);
    if (!link) return null;
    const meta = metas.get(link.documentId);
    const ydoc = ydocs.get(link.documentId);
    if (!meta || !ydoc) return null;
    return {
      id: meta.id,
      title: meta.title,
      content: ydoc.getText("content").toString(),
      role: "viewer",
      updatedAt: meta.updatedAt,
    };
  }

  async function recordVersion(
    documentId: string,
    source: VersionSource,
    label: string | null,
    createdBy: string | null,
  ): Promise<DocumentVersionMeta> {
    const meta = metas.get(documentId);
    const ydoc = ydocs.get(documentId);
    if (!meta || !ydoc) throw new StorageConflict("文档不存在", 404);
    const created = await store.createDocumentVersion({
      id: randomUUID(),
      documentId,
      title: meta.title,
      state: Y.encodeStateAsUpdate(ydoc),
      source,
      label,
      createdBy,
      createdAt: new Date().toISOString(),
    });
    lastAutoSnapshot.set(documentId, {
      at: Date.now(),
      content: ydoc.getText("content").toString(),
    });
    return created;
  }

  async function listVersions(documentId: string, userId: string): Promise<DocumentVersionMeta[]> {
    const role = await resolveRole(documentId, userId);
    if (!role) throw new StorageConflict("无权访问此文档", 403);
    return store.listDocumentVersions(documentId);
  }

  async function createVersion(
    documentId: string,
    userId: string,
    label: string | null = null,
  ): Promise<DocumentVersionMeta> {
    const role = await resolveRole(documentId, userId);
    if (!role || role === "viewer") throw new StorageConflict("无权创建文档版本", 403);
    return write(() => recordVersion(documentId, "manual", label, userId));
  }

  async function getVersion(
    documentId: string,
    versionId: string,
    userId: string,
  ): Promise<DocumentVersionDetail | null> {
    const role = await resolveRole(documentId, userId);
    if (!role) throw new StorageConflict("无权访问此文档", 403);
    const version = await store.getDocumentVersion(documentId, versionId);
    if (!version) return null;
    const { state, ...meta } = version;
    return {
      ...meta,
      content: decodeStateContent(state),
    };
  }

  async function restoreVersion(
    documentId: string,
    versionId: string,
    userId: string,
  ): Promise<{ document: DocumentMeta; version: DocumentVersionMeta } | null> {
    const role = await resolveRole(documentId, userId);
    if (!role || role === "viewer") throw new StorageConflict("无权恢复文档版本", 403);
    return write(async () => {
      const meta = metas.get(documentId);
      const ydoc = ydocs.get(documentId);
      if (!meta || !ydoc) return null;
      const target = await store.getDocumentVersion(documentId, versionId);
      if (!target) return null;
      const targetContent = decodeStateContent(target.state);
      const currentContent = ydoc.getText("content").toString();

      // Save a pre-restore safety snapshot if content or title differs from target
      if (currentContent !== targetContent || meta.title !== target.title) {
        await recordVersion(documentId, "restore", `恢复至 v${target.versionNumber} 前`, userId);
      }

      // Collaboration-safe diff replacement inside a Yjs transaction
      ydoc.transact(() => {
        applyTextDiff(ydoc.getText("content"), targetContent);
      });

      meta.title = target.title;
      meta.updatedAt = new Date().toISOString();
      await save(meta, ydoc);

      const restoredVersion = await recordVersion(
        documentId,
        "restore",
        `已恢复至 v${target.versionNumber}`,
        userId,
      );
      const state = await store.getUserDocumentState(userId, documentId);
      return {
        document: mergeMeta(meta, state, role),
        version: restoredVersion,
      };
    });
  }

  return {
    entries: (): Iterable<[StoredDocumentMeta, Y.Doc]> =>
      [...metas].flatMap(([id, meta]) => {
        const ydoc = ydocs.get(id);
        return ydoc ? [[meta, ydoc] as [StoredDocumentMeta, Y.Doc]] : [];
      }),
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
    listMembers,
    addMember,
    updateMemberRole,
    removeMember,
    listShareLinks,
    createShareLink,
    revokeShareLink,
    getSharedDocument,
    listVersions,
    createVersion,
    getVersion,
    restoreVersion,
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
  | "entries"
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
