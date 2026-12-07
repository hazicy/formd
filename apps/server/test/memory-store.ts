import { memoryAdapter } from "better-auth/adapters/memory";
import type {
  CollaboratorRole,
  DocumentMeta,
  DocumentMember,
  DocumentRole,
  DocumentShareLink,
  Folder,
  UserDocumentState,
} from "@formd/shared";
import {
  HttpError,
  folderRemoval,
  toUserDocumentState,
  validateFolder,
  type AppStore,
  type ListDocumentsFilter,
  type StoredCommentThread,
  type StoredCommentThreadEntry,
  type StoredDocument,
  type StoredDocumentVersion,
  type StoredUserDocumentState,
} from "../src/storage/index";

export function createMemoryStore(): AppStore {
  const authData: Record<string, unknown[]> = {
    user: [],
    session: [],
    account: [],
    verification: [],
  };
  const records = new Map<string, StoredDocument>();
  const folders = new Map<string, Folder>();
  const states = new Map<string, StoredUserDocumentState>();
  const members = new Map<
    string,
    {
      documentId: string;
      userId: string;
      role: CollaboratorRole;
      invitedBy: string | null;
      createdAt: string;
      updatedAt: string;
    }
  >();
  const shareLinks = new Map<string, DocumentShareLink>();
  const versions = new Map<string, StoredDocumentVersion[]>();
  const commentThreads = new Map<string, StoredCommentThread[]>();
  const apiTokens = new Map<
    string,
    {
      id: string;
      userId: string;
      name: string;
      tokenHash: string;
      tokenPrefix: string;
      createdAt: string;
      lastUsedAt: string | null;
      expiresAt: string | null;
      revokedAt: string | null;
    }
  >();

  const stateKey = (userId: string, documentId: string) => `${userId}:${documentId}`;
  const memberKey = (documentId: string, userId: string) => `${documentId}:${userId}`;

  interface MemoryUserRecord {
    id: string;
    email: string;
    name: string;
    avatarColor?: string | null;
    image?: string | null;
    emailVerified?: boolean;
    createdAt?: string | Date;
    updatedAt?: string | Date;
  }

  function allUsers(): MemoryUserRecord[] {
    return (authData.user ?? []) as MemoryUserRecord[];
  }

  function compareMeta(a: DocumentMeta, b: DocumentMeta): number {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;

    if (a.pinnedAt && b.pinnedAt && a.pinnedAt !== b.pinnedAt) {
      return b.pinnedAt.localeCompare(a.pinnedAt);
    }

    return b.updatedAt.localeCompare(a.updatedAt);
  }

  function matchDocsForUser(userId: string, options: ListDocumentsFilter = {}) {
    const scope = options.scope ?? "all";
    const items: Array<{ meta: DocumentMeta; contentText: string }> = [];

    for (const doc of records.values()) {
      const isOwner = doc.ownerId === userId;
      const member = members.get(memberKey(doc.id, userId));
      const role: DocumentRole | undefined = isOwner ? "owner" : member?.role;
      if (!role) continue;
      if (scope === "owned" && !isOwner) continue;
      if (scope === "shared" && isOwner) continue;

      if (options.folderId !== undefined && (!isOwner || doc.folderId !== options.folderId)) {
        continue;
      }

      const state = toUserDocumentState(states.get(stateKey(userId, doc.id)));
      if (options.pinned !== undefined && state.isPinned !== options.pinned) continue;
      if (options.favorited !== undefined && state.isFavorited !== options.favorited) continue;

      items.push({
        meta: {
          id: doc.id,
          ownerId: doc.ownerId,
          title: doc.title,
          folderId: doc.folderId,
          createdAt: doc.createdAt,
          updatedAt: doc.updatedAt,
          ...state,
          role,
        },
        contentText: doc.contentText,
      });
    }

    return items;
  }

  return {
    authDatabase: memoryAdapter(authData),

    async loadDocuments() {
      return [...records.values()].map((doc) => ({ ...doc }));
    },

    async getDocument(id) {
      const doc = records.get(id);

      return doc ? { ...doc } : null;
    },

    async getDocumentMeta(id) {
      const doc = records.get(id);
      if (!doc) return null;
      const { state: _state, contentText: _contentText, ...meta } = doc;

      return { ...meta };
    },

    async listDocumentsForUser(userId, options = {}) {
      return matchDocsForUser(userId, options)
        .map((entry) => entry.meta)
        .sort(compareMeta);
    },

    async searchDocumentsForUser(userId, terms, options = {}) {
      const lowered = terms.map((t) => t.toLowerCase());

      return matchDocsForUser(userId, options).filter(({ meta, contentText }) => {
        const titleLower = meta.title.toLowerCase();
        const contentLower = contentText.toLowerCase();

        return lowered.every((term) => titleLower.includes(term) || contentLower.includes(term));
      });
    },

    async upsertDocument(doc) {
      if (doc.folderId && !folders.has(doc.folderId)) throw new HttpError("文件夹不存在", 404);
      records.set(doc.id, { ...doc });
    },

    async replaceUnresolvedCommentThreads(documentId, threads) {
      if (threads.length === 0) commentThreads.delete(documentId);
      else
        commentThreads.set(
          documentId,
          threads.map((t) => ({ ...t })),
        );
    },

    async listUnresolvedCommentThreadsForUser(userId) {
      const result: StoredCommentThreadEntry[] = [];

      for (const [documentId, threads] of commentThreads) {
        const doc = records.get(documentId);
        if (!doc) continue;
        const isOwner = doc.ownerId === userId;
        const hasMember = members.has(memberKey(documentId, userId));
        if (!isOwner && !hasMember) continue;

        for (const thread of threads) {
          result.push({
            documentId,
            documentTitle: doc.title,
            thread: { ...thread },
          });
        }
      }

      return result;
    },

    async updateDocumentMeta(meta) {
      if (meta.folderId && !folders.has(meta.folderId)) throw new HttpError("文件夹不存在", 404);
      const existing = records.get(meta.id);
      if (!existing) return;
      records.set(meta.id, {
        ...existing,
        title: meta.title,
        folderId: meta.folderId,
        updatedAt: meta.updatedAt,
      });
    },

    async deleteDocument(id) {
      records.delete(id);
      commentThreads.delete(id);

      for (const [key, entry] of states) {
        if (entry.documentId === id) states.delete(key);
      }

      for (const [key, entry] of members) {
        if (entry.documentId === id) members.delete(key);
      }

      for (const [key, entry] of shareLinks) {
        if (entry.documentId === id) shareLinks.delete(key);
      }

      versions.delete(id);
    },

    async listUserDocumentStates(userId) {
      const result = new Map<string, UserDocumentState>();

      for (const entry of states.values()) {
        if (entry.userId === userId) {
          result.set(entry.documentId, toUserDocumentState(entry));
        }
      }

      return result;
    },

    async getUserDocumentState(userId, documentId) {
      return toUserDocumentState(states.get(stateKey(userId, documentId)));
    },

    async setUserDocumentState(userId, documentId, changes) {
      if (!records.has(documentId)) {
        throw new HttpError("文档不存在", 404);
      }

      const key = stateKey(userId, documentId);
      const existing = states.get(key);
      const now = new Date().toISOString();
      const nextPinnedAt =
        changes.pinned === undefined
          ? (existing?.pinnedAt ?? null)
          : changes.pinned
            ? (existing?.pinnedAt ?? now)
            : null;
      const nextFavoritedAt =
        changes.favorited === undefined
          ? (existing?.favoritedAt ?? null)
          : changes.favorited
            ? (existing?.favoritedAt ?? now)
            : null;

      if (nextPinnedAt === null && nextFavoritedAt === null) {
        states.delete(key);

        return toUserDocumentState(null);
      }

      const next: StoredUserDocumentState = {
        userId,
        documentId,
        pinnedAt: nextPinnedAt,
        favoritedAt: nextFavoritedAt,
        updatedAt: now,
      };
      states.set(key, next);

      return toUserDocumentState(next);
    },

    async listFolders(ownerId) {
      return [...folders.values()]
        .filter((f) => f.ownerId === ownerId)
        .sort((a, b) => a.name.localeCompare(b.name));
    },

    async createFolder(folder) {
      validateFolder([...folders.values()], folder);
      folders.set(folder.id, folder);

      return folder;
    },

    async updateFolder(id, ownerId, changes) {
      const previous = folders.get(id);
      if (!previous || previous.ownerId !== ownerId) throw new HttpError("文件夹不存在", 404);
      const folder = {
        ...previous,
        ...changes,
        updatedAt: new Date().toISOString(),
      };
      validateFolder([...folders.values()], folder);
      folders.set(id, folder);

      return folder;
    },

    async deleteFolder(id, ownerId) {
      const { parentId, moved } = folderRemoval([...folders.values()], id, ownerId);
      for (const folder of moved) folders.set(folder.id, folder);

      for (const doc of records.values()) {
        if (doc.folderId === id) doc.folderId = parentId;
      }

      folders.delete(id);

      return parentId;
    },

    async findUserByEmail(email) {
      const normalized = email.trim().toLowerCase();
      const found = allUsers().find((u) => u.email.toLowerCase() === normalized);

      return found
        ? {
            id: found.id,
            email: found.email,
            name: found.name,
            avatarColor: found.avatarColor ?? null,
          }
        : null;
    },

    async findUserById(id) {
      const found = allUsers().find((u) => u.id === id);

      return found
        ? {
            id: found.id,
            email: found.email,
            name: found.name,
            avatarColor: found.avatarColor ?? null,
          }
        : null;
    },

    async listDocumentMembers(documentId) {
      const usersById = new Map(allUsers().map((u) => [u.id, u]));
      const list: DocumentMember[] = [];

      for (const entry of members.values()) {
        if (entry.documentId !== documentId) continue;
        const found = usersById.get(entry.userId);
        if (!found) continue;
        list.push({
          documentId: entry.documentId,
          userId: entry.userId,
          email: found.email,
          name: found.name,
          avatarColor: found.avatarColor ?? null,
          role: entry.role,
          createdAt: entry.createdAt,
          updatedAt: entry.updatedAt,
        });
      }

      return list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    },

    async listUserMemberships(userId) {
      const map = new Map<string, CollaboratorRole>();

      for (const entry of members.values()) {
        if (entry.userId === userId) map.set(entry.documentId, entry.role);
      }

      return map;
    },

    async getDocumentMemberRole(documentId, userId) {
      return members.get(memberKey(documentId, userId))?.role ?? null;
    },

    async upsertDocumentMember({ documentId, userId, role, invitedBy }) {
      if (!records.has(documentId)) throw new HttpError("文档不存在", 404);
      const found = allUsers().find((u) => u.id === userId);
      if (!found) throw new HttpError("用户不存在", 404);
      const key = memberKey(documentId, userId);
      const existing = members.get(key);
      const now = new Date().toISOString();
      const next = {
        documentId,
        userId,
        role,
        invitedBy: existing?.invitedBy ?? invitedBy,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      members.set(key, next);

      return {
        documentId: next.documentId,
        userId: next.userId,
        email: found.email,
        name: found.name,
        avatarColor: found.avatarColor ?? null,
        role: next.role,
        createdAt: next.createdAt,
        updatedAt: next.updatedAt,
      };
    },

    async removeDocumentMember(documentId, userId) {
      return members.delete(memberKey(documentId, userId));
    },

    async listShareLinks(documentId) {
      return [...shareLinks.values()]
        .filter((link) => link.documentId === documentId && link.revokedAt === null)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    async createShareLink(link) {
      if (!records.has(link.documentId)) throw new HttpError("文档不存在", 404);
      shareLinks.set(link.id, { ...link });

      return { ...link };
    },

    async revokeShareLink(documentId, linkId) {
      const existing = shareLinks.get(linkId);

      if (!existing || existing.documentId !== documentId || existing.revokedAt !== null) {
        return false;
      }

      shareLinks.set(linkId, { ...existing, revokedAt: new Date().toISOString() });

      return true;
    },

    async findActiveShareLinkByToken(token) {
      for (const link of shareLinks.values()) {
        if (link.token !== token || link.revokedAt !== null) continue;
        if (link.expiresAt && new Date(link.expiresAt).getTime() <= Date.now()) return null;

        return { ...link };
      }

      return null;
    },

    async listDocumentVersions(documentId) {
      const list = versions.get(documentId) ?? [];

      return [...list]
        .sort((a, b) => b.versionNumber - a.versionNumber)
        .map(({ state: _state, ...meta }) => ({ ...meta }));
    },

    async getDocumentVersion(documentId, versionId) {
      const list = versions.get(documentId) ?? [];
      const found = list.find((v) => v.id === versionId);

      return found ? { ...found, state: new Uint8Array(found.state) } : null;
    },

    async createDocumentVersion(version) {
      if (!records.has(version.documentId)) throw new HttpError("文档不存在", 404);
      const list = versions.get(version.documentId) ?? [];
      const maxNum = list.reduce((max, item) => Math.max(max, item.versionNumber), 0);
      const author = version.createdBy
        ? allUsers().find((u) => u.id === version.createdBy)
        : undefined;
      const stored: StoredDocumentVersion = {
        id: version.id,
        documentId: version.documentId,
        versionNumber: maxNum + 1,
        title: version.title,
        state: new Uint8Array(version.state),
        source: version.source,
        label: version.label,
        createdBy: version.createdBy,
        createdByName: author?.name ?? null,
        createdAt: version.createdAt,
      };
      list.push(stored);
      versions.set(version.documentId, list);
      const { state: _state, ...meta } = stored;

      return { ...meta };
    },

    async pruneAutoVersions(documentId, keepCount) {
      const list = versions.get(documentId);
      if (!list) return;
      const autoSorted = list
        .filter((v) => v.source === "auto")
        .sort((a, b) => b.versionNumber - a.versionNumber);
      const dropIds = new Set(autoSorted.slice(keepCount).map((v) => v.id));

      if (dropIds.size > 0) {
        versions.set(
          documentId,
          list.filter((v) => !dropIds.has(v.id)),
        );
      }
    },

    async listApiTokens(userId) {
      return [...apiTokens.values()]
        .filter((token) => token.userId === userId && token.revokedAt === null)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(({ id, name, tokenPrefix, createdAt, lastUsedAt, expiresAt }) => ({
          id,
          name,
          tokenPrefix,
          createdAt,
          lastUsedAt,
          expiresAt,
        }));
    },

    async createApiToken(input) {
      apiTokens.set(input.id, {
        ...input,
        lastUsedAt: null,
        revokedAt: null,
      });

      return {
        id: input.id,
        name: input.name,
        tokenPrefix: input.tokenPrefix,
        createdAt: input.createdAt,
        lastUsedAt: null,
        expiresAt: input.expiresAt,
      };
    },

    async revokeApiToken(id, userId) {
      const existing = apiTokens.get(id);
      if (!existing || existing.userId !== userId || existing.revokedAt !== null) return false;
      existing.revokedAt = new Date().toISOString();

      return true;
    },

    async resolveApiToken(tokenHash) {
      const record = [...apiTokens.values()].find((token) => token.tokenHash === tokenHash);
      if (!record || record.revokedAt !== null) return null;
      if (record.expiresAt && new Date(record.expiresAt).getTime() <= Date.now()) return null;
      const owner = allUsers().find((u) => u.id === record.userId);
      if (!owner) return null;
      record.lastUsedAt = new Date().toISOString();

      return {
        tokenId: record.id,
        user: {
          id: owner.id,
          email: owner.email,
          name: owner.name,
          avatarColor: owner.avatarColor ?? null,
          image: owner.image ?? null,
          emailVerified: owner.emailVerified ?? false,
          createdAt: owner.createdAt
            ? new Date(owner.createdAt).toISOString()
            : new Date().toISOString(),
          updatedAt: owner.updatedAt
            ? new Date(owner.updatedAt).toISOString()
            : new Date().toISOString(),
        },
      };
    },

    close: async () => {},
  };
}
