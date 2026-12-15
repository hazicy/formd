import { type FormdApi } from "@formd/client";
import { type Folder, type DocumentMeta } from "@formd/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import type { EntryCommand, LibraryAction } from "./LibraryControls";

export type DocumentView = "all" | "recent" | "favorites";

function readStoredIds(key: string): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");

    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function useDocumentLibrary({
  client,
  documentId,
  openDocument,
  reportError,
  notify,
}: {
  client: FormdApi;
  documentId: string;
  openDocument: (id: string) => void;
  reportError: (message: string) => void;
  notify: (message: string) => void;
}) {
  const [docs, setDocuments] = useState<DocumentMeta[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const refreshVersion = useRef(0);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [view, setView] = useState<DocumentView>("all");
  const [recent, setRecent] = useState(() => readStoredIds("formd.recent"));
  const [lastOpenedId, setLastOpenedId] = useState<string | undefined>(undefined);
  const [action, setAction] = useState<LibraryAction | null>(null);
  useEffect(() => {
    try {
      localStorage.setItem("formd.recent", JSON.stringify(recent));
    } catch {
      /* storage may be disabled */
    }
  }, [recent]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const currentFolder = folders.find((folder) => folder.id === folderId);
  const currentFolderId = currentFolder?.id ?? null;
  const selectedDocument = docs.find((doc) => doc.id === documentId);
  const openedDocumentId = selectedDocument?.id;

  if (openedDocumentId && openedDocumentId !== lastOpenedId) {
    setLastOpenedId(openedDocumentId);
    setRecent((previous) =>
      [openedDocumentId, ...previous.filter((id) => id !== openedDocumentId)].slice(0, 100),
    );
  }

  function toggleFavorite(id: string) {
    const target = docs.find((doc) => doc.id === id);
    if (!target) return;
    const next = !target.isFavorited;
    setDocuments((entries) =>
      entries.map((entry) => (entry.id === id ? { ...entry, isFavorited: next } : entry)),
    );
    void mutateLibrary(() => client.documents.favorite(id, next));
  }

  function togglePin(id: string) {
    const target = docs.find((doc) => doc.id === id);
    if (!target) return;
    const next = !target.isPinned;
    setDocuments((entries) =>
      entries.map((entry) => (entry.id === id ? { ...entry, isPinned: next } : entry)),
    );
    void mutateLibrary(() => client.documents.pin(id, next));
  }

  const byFolderId = new Map(folders.map((folder) => [folder.id, folder]));

  function folderAncestors(id: string) {
    const ancestors: Folder[] = [];
    const visited = new Set<string>();
    let folder = byFolderId.get(id);

    while (folder && !visited.has(folder.id)) {
      ancestors.push(folder);
      visited.add(folder.id);
      folder = byFolderId.get(folder.parentId ?? "");
    }

    return ancestors;
  }

  function folderPath(id: string) {
    return folderAncestors(id)
      .reverse()
      .map((folder) => folder.name)
      .join(" / ");
  }

  const folderOptions = [
    { value: "", label: "根目录" },
    ...folders.map((folder) => ({
      value: folder.id,
      label: folderPath(folder.id),
    })),
  ];

  async function runMutation(mutation: () => Promise<void>) {
    setBusy(true);

    try {
      await mutation();
    } catch (error) {
      reportError(String(error));
    } finally {
      setBusy(false);
    }
  }

  function mutateLibrary(mutation: () => Promise<unknown>) {
    return runMutation(async () => {
      await mutation();
      await refresh();
    });
  }

  function createFolder() {
    setAction({
      title: "新建文件夹",
      initialName: "",
      run: (name) => createFolderInline(name, currentFolderId),
    });
  }

  function createFolderInline(name: string, parentId: string | null) {
    const trimmed = name.trim();
    if (!trimmed) return;
    void mutateLibrary(async () => {
      const folder = await client.folders.create(trimmed, parentId);
      setFolderId(folder.id);
    });
  }

  function createDocumentInline(title: string, folderId: string | null) {
    const trimmed = title.trim();
    if (!trimmed) return;
    void runMutation(async () => {
      const created = await client.documents.create(trimmed, undefined, folderId);
      setDocuments((entries) => [created, ...entries]);
      openDocument(created.id);
    });
  }

  function renameEntry(entry: Folder | DocumentMeta, name: string) {
    const trimmed = name.trim();
    const current = "parentId" in entry ? entry.name : entry.title;
    if (!trimmed || trimmed === current) return;
    if ("parentId" in entry) {
      void mutateLibrary(() => client.folders.update(entry.id, { name: trimmed }));
    } else {
      void mutateLibrary(() => client.documents.rename(entry.id, trimmed));
    }
  }

  function moveEntry(entry: Folder | DocumentMeta, targetFolderId: string | null) {
    if ("parentId" in entry) {
      if (entry.parentId === targetFolderId) return;
      if (
        targetFolderId &&
        (targetFolderId === entry.id ||
          folderAncestors(targetFolderId).some((ancestor) => ancestor.id === entry.id))
      ) {
        return;
      }
      void mutateLibrary(() => client.folders.update(entry.id, { parentId: targetFolderId }));
    } else {
      if (entry.folderId === targetFolderId) return;
      void mutateLibrary(() => client.documents.move(entry.id, targetFolderId));
    }
  }

  const refresh = useCallback(async () => {
    const version = ++refreshVersion.current;

    try {
      const [data, directories] = await Promise.all([
        client.documents.list(),
        client.folders.list(),
      ]);

      if (version === refreshVersion.current) {
        setFolders(directories);
        setDocuments(data);
        reportError("");
      }

      return data;
    } catch (e) {
      if (version === refreshVersion.current) reportError(String(e));

      return null;
    } finally {
      if (version === refreshVersion.current) setLoading(false);
    }
  }, [client, reportError]);

  useEffect(() => {
    void refresh();

    return client.events.subscribe(() => void refresh(), {
      debounceMs: 150,
      onConnect: (reconnected) => {
        if (reconnected) void refresh();
      },
    });
  }, [client, refresh]);

  function createDocument() {
    void runMutation(async () => {
      const created = await client.documents.create(undefined, undefined, currentFolderId);
      setDocuments((entries) => [created, ...entries]);
      openDocument(created.id);
    });
  }

  function deleteDocument(target: DocumentMeta) {
    void runMutation(async () => {
      await client.documents.delete(target.id);
      setDocuments((entries) => entries.filter((entry) => entry.id !== target.id));
      if (location.hash.slice(1) === target.id)
        openDocument(docs.find((entry) => entry.id !== target.id)?.id ?? "");
    });
  }

  function manageEntry(entry: Folder | DocumentMeta, command: EntryCommand) {
    if ("parentId" in entry) {
      manageFolder(entry, command);

      return;
    }

    if (command === "rename") {
      setAction({
        title: "重命名文档",
        initialName: entry.title,
        run: (name) => void mutateLibrary(() => client.documents.rename(entry.id, name)),
      });
    } else if (command === "move") {
      setAction({
        title: "移动文档",
        destination: {
          initialValue: entry.folderId ?? "",
          options: folderOptions,
        },
        run: (value) => void mutateLibrary(() => client.documents.move(entry.id, value || null)),
      });
    } else {
      setAction({
        title: `删除「${entry.title}」？`,
        description: "此操作无法撤销。",
        run: () => deleteDocument(entry),
      });
    }
  }

  function manageFolder(folder: Folder, command: EntryCommand) {
    if (command === "rename") {
      setAction({
        title: "重命名文件夹",
        initialName: folder.name,
        run: (name) => void mutateLibrary(() => client.folders.update(folder.id, { name })),
      });
    } else if (command === "move") {
      setAction({
        title: "移动文件夹",
        destination: {
          initialValue: folder.parentId ?? "",
          options: folderOptions.filter(
            (option) =>
              !folderAncestors(option.value).some((ancestor) => ancestor.id === folder.id),
          ),
        },
        run: (value) =>
          void mutateLibrary(() => client.folders.update(folder.id, { parentId: value || null })),
      });
    } else {
      setAction({
        title: `删除「${folderPath(folder.id) || folder.name}」？`,
        description:
          "只删除这个文件夹。里面的文档和子文件夹会移到上一级，同名子文件夹会自动加编号。",
        run: () =>
          void mutateLibrary(async () => {
            const { parentId = folder.parentId } = await client.folders.delete(folder.id);
            setFolderId((id) => (id === folder.id ? parentId : id));
            notify(`已删除「${folder.name}」，内容保留在上一级`);
          }),
      });
    }
  }

  const searchDocuments = useCallback(
    (query: string, signal?: AbortSignal) =>
      client.documents.search(
        {
          q: query,
          ...(currentFolderId ? { folderId: currentFolderId } : {}),
          ...(view === "favorites" ? { favorited: true } : {}),
        },
        signal,
      ),
    [client, currentFolderId, view],
  );

  return {
    docs,
    folders,
    selectedDocument,
    currentFolder,
    currentFolderId,
    chooseFolder: setFolderId,
    view,
    setView,
    loading,
    busy,
    recent,
    folderPath,
    searchDocuments,
    toggleFavorite,
    togglePin,
    manageEntry,
    createFolder,
    createFolderInline,
    createDocument,
    createDocumentInline,
    renameEntry,
    moveEntry,
    refresh,
    action,
    dismissAction: () => setAction(null),
    updateDocument: (updated: DocumentMeta) =>
      setDocuments((entries) =>
        entries.map((entry) => (entry.id === updated.id ? updated : entry)),
      ),
  };
}
