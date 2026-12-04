import type { Folder, User, UserDocumentState } from '@formd/shared';
import {
  StorageConflict,
  folderRemoval,
  toUserDocumentState,
  validateFolder,
  type AppStore,
  type StoredDocument,
  type StoredSession,
  type StoredUser,
  type StoredUserDocumentState,
} from '../src/storage/index.js';

export function createMemoryStore(): AppStore {
  const users = new Map<string, StoredUser>();
  const sessions = new Map<string, StoredSession>();
  const records = new Map<string, StoredDocument>();
  const folders = new Map<string, Folder>();
  const states = new Map<string, StoredUserDocumentState>();

  const stateKey = (userId: string, documentId: string) =>
    `${userId}:${documentId}`;

  return {
    async createUser(user) {
      for (const existing of users.values()) {
        if (existing.username === user.username) {
          throw new StorageConflict('用户名已被占用', 409);
        }
      }
      users.set(user.id, { ...user });
      const { passwordHash: _, ...publicUser } = user;
      return publicUser;
    },

    async findUserById(id) {
      const user = users.get(id);
      return user ? { ...user } : null;
    },

    async findUserByUsername(username) {
      for (const user of users.values()) {
        if (user.username === username) return { ...user };
      }
      return null;
    },

    async updateUser(id, changes) {
      const existing = users.get(id);
      if (!existing) throw new StorageConflict('用户不存在', 404);
      const updated: StoredUser = {
        ...existing,
        ...changes,
        updatedAt: new Date().toISOString(),
      };
      users.set(id, updated);
      const { passwordHash: _, ...publicUser } = updated;
      return publicUser;
    },

    async createSession(session) {
      sessions.set(session.id, { ...session });
    },

    async findSessionByTokenHash(tokenHash) {
      for (const session of sessions.values()) {
        if (session.tokenHash === tokenHash) {
          const user = users.get(session.userId);
          if (!user) return null;
          const { passwordHash: _, ...publicUser } = user;
          return { session: { ...session }, user: publicUser };
        }
      }
      return null;
    },

    async deleteSession(id) {
      sessions.delete(id);
    },

    async pruneExpiredSessions(nowIso) {
      const now = Date.parse(nowIso);
      let removed = 0;
      for (const [id, session] of sessions) {
        if (Date.parse(session.expiresAt) <= now) {
          sessions.delete(id);
          removed++;
        }
      }
      return removed;
    },

    async loadDocuments() {
      return [...records.values()].map((doc) => ({ ...doc }));
    },

    async upsertDocument(doc) {
      if (doc.folderId && !folders.has(doc.folderId))
        throw new StorageConflict('文件夹不存在', 404);
      records.set(doc.id, { ...doc });
    },

    async deleteDocument(id) {
      records.delete(id);
      for (const [key, entry] of states) {
        if (entry.documentId === id) states.delete(key);
      }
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
        throw new StorageConflict('文档不存在', 404);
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
      if (!previous || previous.ownerId !== ownerId)
        throw new StorageConflict('文件夹不存在', 404);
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
      const { parentId, moved } = folderRemoval(
        [...folders.values()],
        id,
        ownerId,
      );
      for (const folder of moved) folders.set(folder.id, folder);
      for (const doc of records.values()) {
        if (doc.folderId === id) doc.folderId = parentId;
      }
      folders.delete(id);
      return parentId;
    },

    async close() {},
  };
}
