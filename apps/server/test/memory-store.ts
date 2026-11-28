import type { Folder } from '@formd/shared';
import {
  StorageConflict,
  folderRemoval,
  validateFolder,
  type DocumentStore,
  type StoredDocument,
} from '../src/storage/index.js';

export function createMemoryDocumentStore(): DocumentStore {
  const records = new Map<string, StoredDocument>();
  const folders = new Map<string, Folder>();
  return {
    async load() {
      return [...records.values()].map((doc) => ({ ...doc }));
    },
    async upsert(doc) {
      if (doc.folderId && !folders.has(doc.folderId))
        throw new StorageConflict('文件夹不存在', 404);
      records.set(doc.id, { ...doc });
    },
    async delete(id) {
      records.delete(id);
    },
    async listFolders() {
      return [...folders.values()];
    },
    async createFolder(folder) {
      validateFolder([...folders.values()], folder);
      folders.set(folder.id, folder);
      return folder;
    },
    async updateFolder(id, changes) {
      const previous = folders.get(id);
      if (!previous) throw new StorageConflict('文件夹不存在', 404);
      const folder = {
        ...previous,
        ...changes,
        updatedAt: new Date().toISOString(),
      };
      validateFolder([...folders.values()], folder);
      folders.set(id, folder);
      return folder;
    },
    async deleteFolder(id) {
      const { parentId, moved } = folderRemoval([...folders.values()], id);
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
