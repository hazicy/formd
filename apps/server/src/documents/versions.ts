import { randomUUID } from "node:crypto";
import * as Y from "yjs";
import type {
  DocumentMeta,
  DocumentRole,
  DocumentVersionDetail,
  DocumentVersionMeta,
  UserDocumentState,
  VersionSource,
} from "@formd/shared";
import { HttpError, type AppStore, type StoredDocumentMeta } from "../storage/index";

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

export interface DocumentVersionsContext {
  store: AppStore;
  ensureLoaded(documentId: string): Promise<{ meta: StoredDocumentMeta; ydoc: Y.Doc } | null>;
  lastAutoSnapshot: Map<string, { at: number; content: string }>;
  resolveRole(documentId: string, userId: string): Promise<DocumentRole | null>;
  writeDoc<T>(documentId: string, operation: () => Promise<T>): Promise<T>;
  save(meta: StoredDocumentMeta, ydoc: Y.Doc): Promise<void>;
  mergeMeta(meta: StoredDocumentMeta, state?: UserDocumentState, role?: DocumentRole): DocumentMeta;
}

export function createDocumentVersionsOps(ctx: DocumentVersionsContext) {
  const { store, ensureLoaded, lastAutoSnapshot, resolveRole, writeDoc, save, mergeMeta } = ctx;

  async function recordVersion(
    documentId: string,
    source: VersionSource,
    label: string | null,
    createdBy: string | null,
  ): Promise<DocumentVersionMeta> {
    const loaded = await ensureLoaded(documentId);
    if (!loaded) throw new HttpError("文档不存在", 404);
    const { meta, ydoc } = loaded;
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
    if (!role) throw new HttpError("无权访问此文档", 403);

    return store.listDocumentVersions(documentId);
  }

  async function createVersion(
    documentId: string,
    userId: string,
    label: string | null = null,
  ): Promise<DocumentVersionMeta> {
    const role = await resolveRole(documentId, userId);
    if (!role || role === "viewer") throw new HttpError("无权创建文档版本", 403);

    return writeDoc(documentId, () => recordVersion(documentId, "manual", label, userId));
  }

  async function getVersion(
    documentId: string,
    versionId: string,
    userId: string,
  ): Promise<DocumentVersionDetail | null> {
    const role = await resolveRole(documentId, userId);
    if (!role) throw new HttpError("无权访问此文档", 403);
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
    if (!role || role === "viewer") throw new HttpError("无权恢复文档版本", 403);

    return writeDoc(documentId, async () => {
      const loaded = await ensureLoaded(documentId);
      if (!loaded) return null;
      const { meta, ydoc } = loaded;
      const target = await store.getDocumentVersion(documentId, versionId);
      if (!target) return null;
      const targetContent = decodeStateContent(target.state);
      const currentContent = ydoc.getText("content").toString();

      if (currentContent !== targetContent || meta.title !== target.title) {
        await recordVersion(documentId, "restore", `恢复至 v${target.versionNumber} 前`, userId);
      }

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
    recordVersion,
    listVersions,
    createVersion,
    getVersion,
    restoreVersion,
  };
}
