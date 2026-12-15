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
import { logger } from "../logger";

const AUTO_SNAPSHOT_INTERVAL_MS = 5 * 60 * 1000;
const IDLE_SNAPSHOT_MS = 60 * 1000;
const MAX_AUTO_VERSIONS = 50;

interface AutoSnapshotState {
  at: number;
  content: string;
  lastActorId: string | null;
  idleTimer?: ReturnType<typeof setTimeout>;
}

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
  resolveRole(documentId: string, userId: string): Promise<DocumentRole | null>;
  writeDoc<T>(documentId: string, operation: () => Promise<T>): Promise<T>;
  save(meta: StoredDocumentMeta, ydoc: Y.Doc): Promise<void>;
  mergeMeta(meta: StoredDocumentMeta, state?: UserDocumentState, role?: DocumentRole): DocumentMeta;
}

export function createDocumentVersionsOps(ctx: DocumentVersionsContext) {
  const { store, ensureLoaded, resolveRole, writeDoc, save, mergeMeta } = ctx;
  const autoSnapshots = new Map<string, AutoSnapshotState>();

  function cancelIdleTimer(state: AutoSnapshotState | undefined) {
    if (state?.idleTimer) {
      clearTimeout(state.idleTimer);
      state.idleTimer = undefined;
    }
  }

  function initSnapshotBaseline(documentId: string, content: string) {
    if (!autoSnapshots.has(documentId)) {
      autoSnapshots.set(documentId, { at: Date.now(), content, lastActorId: null });
    }
  }

  function noteEditor(documentId: string, userId: string | null) {
    if (!userId) return;
    const state = autoSnapshots.get(documentId);
    if (state) state.lastActorId = userId;
  }

  async function saveAutoSnapshot(documentId: string, content: string) {
    const state = autoSnapshots.get(documentId);
    if (!state || state.content === content) return;
    cancelIdleTimer(state);
    await recordVersion(documentId, "auto", null, state.lastActorId);
    await store.pruneAutoVersions(documentId, MAX_AUTO_VERSIONS);
  }

  async function onDocumentSaved(documentId: string, content: string) {
    const nowMs = Date.now();
    const state = autoSnapshots.get(documentId);

    if (!state) {
      autoSnapshots.set(documentId, { at: nowMs, content, lastActorId: null });

      return;
    }

    if (state.content === content) return;

    if (nowMs - state.at >= AUTO_SNAPSHOT_INTERVAL_MS) {
      await saveAutoSnapshot(documentId, content);

      return;
    }

    cancelIdleTimer(state);
    state.idleTimer = setTimeout(() => {
      state.idleTimer = undefined;
      void writeDoc(documentId, async () => {
        const loaded = await ensureLoaded(documentId);
        if (!loaded) return;
        await saveAutoSnapshot(documentId, loaded.ydoc.getText("content").toString());
      }).catch((error) => {
        logger.error("idle auto-snapshot failed", { err: error, documentId });
      });
    }, IDLE_SNAPSHOT_MS);
    state.idleTimer.unref();
  }

  async function flushAutoSnapshot(documentId: string, content: string) {
    const state = autoSnapshots.get(documentId);
    if (!state) return;
    cancelIdleTimer(state);

    if (state.content !== content) {
      await recordVersion(documentId, "auto", null, state.lastActorId);
      await store.pruneAutoVersions(documentId, MAX_AUTO_VERSIONS);
    }

    autoSnapshots.delete(documentId);
  }

  function clearAutoSnapshot(documentId: string) {
    cancelIdleTimer(autoSnapshots.get(documentId));
    autoSnapshots.delete(documentId);
  }

  function clearAllAutoSnapshots() {
    for (const state of autoSnapshots.values()) cancelIdleTimer(state);
    autoSnapshots.clear();
  }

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
    const prev = autoSnapshots.get(documentId);
    cancelIdleTimer(prev);
    autoSnapshots.set(documentId, {
      at: Date.now(),
      content: ydoc.getText("content").toString(),
      lastActorId: null,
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
    initSnapshotBaseline,
    noteEditor,
    onDocumentSaved,
    flushAutoSnapshot,
    clearAutoSnapshot,
    clearAllAutoSnapshots,
    recordVersion,
    listVersions,
    createVersion,
    getVersion,
    restoreVersion,
  };
}
