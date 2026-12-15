import * as vscode from "vscode";
import { ApiError, FormdApi } from "@formd/client";
import { type Folder, type DocumentMeta } from "@formd/shared";
import type { VscodeAuthManager } from "../auth";
import { createDocumentTreeItem } from "./document-item";

type TreeEntry = Folder | DocumentMeta;

type DocumentsViewState = "unauthenticated" | "offline" | "ready";

const treeMime = "application/vnd.code.tree.formd.documents";
const cacheKey = "formd.documentsCache";

type TreeDrag = { server: string; entries: readonly TreeEntry[] };

type CachedTree = { docs: DocumentMeta[]; folders: Folder[] };

export class DocumentsView implements vscode.TreeDataProvider<TreeEntry>, vscode.Disposable {
  private readonly changes = new vscode.EventEmitter<TreeEntry | undefined>();
  readonly onDidChangeTreeData = this.changes.event;
  private docs: DocumentMeta[] = [];
  private folders: Folder[] = [];
  private loadedHost: string | undefined;
  private snapshot = "";
  private generation = 0;
  private inFlight: { host: string; promise: Promise<DocumentMeta[]> } | undefined;
  private lastAuthenticated: boolean;
  private disposed = false;
  private stopEvents: (() => void) | undefined;
  private eventHost: string | undefined;
  private offlineTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly authSubscription: vscode.Disposable;
  readonly view: vscode.TreeView<TreeEntry>;

  constructor(
    private readonly client: () => FormdApi,
    private readonly auth: VscodeAuthManager,
    private readonly state: vscode.Memento,
    private readonly onRefresh?: (server: string, docs: DocumentMeta[], folders: Folder[]) => void,
    private readonly onClear?: () => void,
  ) {
    this.lastAuthenticated = this.auth.isAuthenticated();
    this.view = vscode.window.createTreeView("formd.documents", {
      treeDataProvider: this,
      showCollapseAll: true,
      canSelectMany: true,
      dragAndDropController: {
        dragMimeTypes: [treeMime],
        dropMimeTypes: [treeMime],
        handleDrag: (entries, transfer) => {
          const drag: TreeDrag = { server: this.client().baseUrl, entries };
          transfer.set(treeMime, new vscode.DataTransferItem(drag));
        },
        handleDrop: (target, transfer, token) =>
          this.moveEntries(target, transfer.get(treeMime)?.value, token),
      },
    });
    this.hydrateFromCache();
    this.syncEventSubscription();
    this.view.onDidChangeVisibility((event) => {
      if (event.visible && !this.hasCache()) void this.refresh();
    });
    this.authSubscription = this.auth.onDidChangeAuth((authenticated) => {
      if (authenticated === this.lastAuthenticated) return;
      this.lastAuthenticated = authenticated;
      this.syncEventSubscription();
      void this.refresh();
    });
  }

  private clearOfflineTimer() {
    clearTimeout(this.offlineTimer);
    this.offlineTimer = undefined;
  }

  private syncEventSubscription() {
    if (this.disposed || !this.auth.isAuthenticated()) {
      this.clearOfflineTimer();
      this.stopEvents?.();
      this.stopEvents = undefined;
      this.eventHost = undefined;

      return;
    }

    const client = this.client();
    const host = this.serverHost(client.baseUrl);
    if (this.stopEvents && this.eventHost === host) return;

    this.clearOfflineTimer();
    this.stopEvents?.();
    this.eventHost = host;
    this.stopEvents = client.events.subscribe(
      (event) => {
        if (this.disposed) return;

        if (event.type === "inbox") {
          void this.refreshInboxBadge(client, this.generation);
        } else {
          void this.refresh({ silent: true });
        }
      },
      {
        debounceMs: 150,
        onConnect: (reconnected) => {
          this.clearOfflineTimer();
          if (this.disposed) return;

          if (this.view.description === vscode.l10n.t("Offline")) {
            this.view.description = undefined;
            this.view.message = undefined;
          }

          if (reconnected) void this.refresh({ silent: true });
        },
        onDisconnect: () => {
          if (this.disposed || this.offlineTimer) return;
          this.offlineTimer = setTimeout(() => {
            this.offlineTimer = undefined;
            if (this.disposed || !this.auth.isAuthenticated()) return;
            this.view.description = vscode.l10n.t("Offline");

            if (this.hasCache()) {
              this.view.message = vscode.l10n.t("Offline — showing cached documents.");
            }
          }, 3000);
        },
      },
    );
  }

  private refreshInboxBadge(client: FormdApi, generation: number) {
    return client.documents
      .commentInbox()
      .then((inbox) => {
        if (this.disposed || generation !== this.generation) return;
        this.view.badge = inbox.length
          ? {
              value: inbox.length,
              tooltip: vscode.l10n.t("{0} unread mentions or replies", inbox.length),
            }
          : undefined;
      })
      .catch(() => {});
  }

  hasCache(): boolean {
    return this.loadedHost === this.serverHost(this.client().baseUrl);
  }

  private hydrateFromCache() {
    if (!this.auth.isAuthenticated()) return;
    const baseUrl = this.client().baseUrl;
    const host = this.serverHost(baseUrl);
    const all = this.state.get<Record<string, CachedTree>>(cacheKey, {});
    const cached = all[host];
    if (!cached) return;

    this.docs = cached.docs;
    this.folders = cached.folders;
    this.loadedHost = host;
    this.onRefresh?.(baseUrl, this.docs, this.folders);
    const isEmpty = !this.docs.length && !this.folders.length;
    this.view.description = undefined;
    this.view.message = undefined;
    this.setState("ready", isEmpty);
    this.snapshot = `ready:${host}:${JSON.stringify(this.folders)}:${JSON.stringify(this.docs)}`;
  }

  private saveCache(host: string) {
    const all = { ...this.state.get<Record<string, CachedTree>>(cacheKey, {}) };
    all[host] = { docs: this.docs, folders: this.folders };
    void this.state
      .update(cacheKey, all)
      .then(undefined, (error) => console.error("Formd documents cache:", error));
  }

  findDocument(id: string) {
    return this.docs.find((doc) => doc.id === id);
  }

  getCached(server: string): { docs: DocumentMeta[]; folders: Folder[] } | undefined {
    const host = this.serverHost(server);
    if (this.loadedHost !== host) return undefined;

    return { docs: [...this.docs], folders: [...this.folders] };
  }

  getFolderSegments(folderId: string | null): string[] {
    if (!folderId) return [];
    const byId = new Map(this.folders.map((folder) => [folder.id, folder]));
    const segments: string[] = [];
    const visited = new Set<string>();
    let current: string | null = folderId;

    while (current && !visited.has(current)) {
      visited.add(current);
      const folder = byId.get(current);
      if (!folder) break;
      segments.unshift(folder.name);
      current = folder.parentId;
    }

    return segments;
  }

  patchDocument(id: string, patch: Partial<DocumentMeta>): (() => void) | undefined {
    const index = this.docs.findIndex((doc) => doc.id === id);
    if (index === -1) return undefined;
    const prev = this.docs[index];
    this.docs = this.docs.map((doc, i) => (i === index ? { ...doc, ...patch } : doc));
    const host = this.serverHost(this.client().baseUrl);
    this.snapshot = `ready:${host}:${JSON.stringify(this.folders)}:${JSON.stringify(this.docs)}`;
    this.onRefresh?.(this.client().baseUrl, this.docs, this.folders);
    this.changes.fire(undefined);

    return () => {
      this.docs = this.docs.map((doc) => (doc.id === id ? prev : doc));
      this.snapshot = `ready:${host}:${JSON.stringify(this.folders)}:${JSON.stringify(this.docs)}`;
      this.onRefresh?.(this.client().baseUrl, this.docs, this.folders);
      this.changes.fire(undefined);
    };
  }

  getParent(entry: TreeEntry): TreeEntry | undefined {
    const parentId = "parentId" in entry ? entry.parentId : entry.folderId;

    return parentId ? this.folders.find((folder) => folder.id === parentId) : undefined;
  }

  revealDocument(id: string) {
    if (!this.view.visible) return;
    const doc = this.findDocument(id);
    if (doc) void this.view.reveal(doc, { select: true, focus: false }).then(undefined, () => {});
  }

  getChildren(entry?: TreeEntry): TreeEntry[] {
    if (entry && !("parentId" in entry)) return [];
    const parentId = entry?.id ?? null;

    return [
      ...this.folders.filter((folder) => folder.parentId === parentId),
      ...this.docs
        .filter((doc) => doc.folderId === parentId)
        .sort((a, b) => (a.isPinned === b.isPinned ? 0 : a.isPinned ? -1 : 1)),
    ];
  }

  getTreeItem(doc: TreeEntry): vscode.TreeItem {
    if ("parentId" in doc) {
      const item = new vscode.TreeItem(doc.name, vscode.TreeItemCollapsibleState.Collapsed);
      const count =
        this.folders.filter((f) => f.parentId === doc.id).length +
        this.docs.filter((d) => d.folderId === doc.id).length;
      item.id = `folder:${doc.id}`;
      item.contextValue = "formdFolder";
      item.iconPath = vscode.ThemeIcon.Folder;
      if (count > 0) item.description = String(count);
      const tooltip = new vscode.MarkdownString(undefined, true);
      tooltip.appendMarkdown(`$(folder) **${doc.name}**`);
      tooltip.appendMarkdown(`\n\n${vscode.l10n.t("{0} items", count)}`);
      item.tooltip = tooltip;

      return item;
    }

    return createDocumentTreeItem(doc);
  }

  private async moveEntries(
    target: TreeEntry | undefined,
    drag: TreeDrag | undefined,
    token: vscode.CancellationToken,
  ) {
    const client = this.client();
    if (!drag || drag.server !== client.baseUrl || (target && !("parentId" in target))) return;

    const destination = target?.id ?? null;
    const folders = new Map(this.folders.map((folder) => [folder.id, folder]));
    const ancestors = new Set<string>();

    for (let id = destination; id !== null;) {
      const folder = folders.get(id);
      if (!folder || ancestors.has(id)) return;
      ancestors.add(id);
      id = folder.parentId;
    }

    if (drag.entries.some((entry) => "parentId" in entry && ancestors.has(entry.id))) {
      void vscode.window.showWarningMessage(
        vscode.l10n.t("Cannot move a folder into itself or one of its subfolders."),
      );

      return;
    }

    try {
      await vscode.window.withProgress({ location: { viewId: "formd.documents" } }, async () => {
        for (const entry of drag.entries) {
          if (token.isCancellationRequested || this.client().baseUrl !== drag.server) break;

          if ("parentId" in entry) {
            const folder = folders.get(entry.id);
            if (folder && folder.parentId !== destination)
              await client.folders.update(folder.id, { parentId: destination });
          } else {
            const doc = this.findDocument(entry.id);
            if (doc && doc.folderId !== destination)
              await client.documents.move(doc.id, destination);
          }
        }
      });
    } catch (error) {
      void vscode.window.showErrorMessage(`Formd: ${String(error)}`);
    } finally {
      await this.refresh({ silent: true });
    }
  }

  private setState(state: DocumentsViewState, isEmpty = false) {
    void vscode.commands.executeCommand("setContext", "formd.documentsState", state);
    void vscode.commands.executeCommand("setContext", "formd.empty", state === "ready" && isEmpty);
  }

  private serverHost(baseUrl: string): string {
    try {
      return new URL(baseUrl).host;
    } catch {
      return baseUrl;
    }
  }

  async refresh(options?: { silent?: boolean }): Promise<DocumentMeta[]> {
    const client = this.client();
    const host = this.serverHost(client.baseUrl);

    if (options?.silent && this.inFlight?.host === host) {
      return this.inFlight.promise;
    }

    const generation = ++this.generation;

    if (!this.auth.isAuthenticated()) {
      const nextSnapshot = `unauthenticated:${host}`;
      this.docs = [];
      this.folders = [];
      this.loadedHost = undefined;
      this.onClear?.();
      this.view.description = undefined;
      this.view.message = undefined;
      this.view.badge = undefined;
      this.setState("unauthenticated");

      if (this.snapshot !== nextSnapshot) {
        this.snapshot = nextSnapshot;
        this.changes.fire(undefined);
      }

      return this.docs;
    }

    if (this.loadedHost !== host) {
      this.hydrateFromCache();
    }

    this.syncEventSubscription();

    if (this.loadedHost !== host && !this.docs.length && !this.folders.length) {
      this.view.message = vscode.l10n.t("Loading documents…");
    }

    const run = async () => {
      try {
        const [docs, folders] = await Promise.all([client.documents.list(), client.folders.list()]);
        if (this.disposed || generation !== this.generation) return this.docs;
        this.docs = docs;
        this.folders = folders;
        this.loadedHost = host;
        this.saveCache(host);
        this.onRefresh?.(client.baseUrl, docs, folders);
        const isEmpty = !docs.length && !folders.length;
        this.view.description = undefined;
        this.view.message = undefined;
        this.setState("ready", isEmpty);
        const nextSnapshot = `ready:${host}:${JSON.stringify(folders)}:${JSON.stringify(docs)}`;

        if (this.snapshot !== nextSnapshot) {
          this.snapshot = nextSnapshot;
          this.changes.fire(undefined);
        }

        // Update unread badge independently so it never blocks first-screen tree rendering.
        void this.refreshInboxBadge(client, generation);
      } catch (error) {
        if (!this.disposed && generation === this.generation) {
          if (error instanceof ApiError && error.status === 401) {
            this.docs = [];
            this.folders = [];
            this.loadedHost = undefined;
            this.view.description = undefined;
            this.view.message = undefined;
            this.view.badge = undefined;
            this.setState("unauthenticated");
            void this.auth.handleUnauthorized();
            const nextSnapshot = "unauthenticated:401";

            if (this.snapshot !== nextSnapshot) {
              this.snapshot = nextSnapshot;
              this.changes.fire(undefined);
            }
          } else {
            const hasCachedForHost =
              this.loadedHost === host && (this.docs.length > 0 || this.folders.length > 0);
            this.view.description = vscode.l10n.t("Offline");
            this.view.badge = undefined;
            console.error("Formd documents refresh:", error);

            if (hasCachedForHost) {
              this.view.message = vscode.l10n.t("Offline — showing cached documents.");
            } else {
              this.docs = [];
              this.folders = [];
              this.loadedHost = undefined;
              this.view.message = undefined;
              this.setState("offline");
              const nextSnapshot = `offline:${host}`;

              if (this.snapshot !== nextSnapshot) {
                this.snapshot = nextSnapshot;
                this.changes.fire(undefined);
              }
            }
          }
        }
      }

      return this.docs;
    };

    const promise = options?.silent
      ? run()
      : Promise.resolve(
          vscode.window.withProgress({ location: { viewId: "formd.documents" } }, run),
        );

    this.inFlight = { host, promise };
    void promise.finally(() => {
      if (this.inFlight?.promise === promise) this.inFlight = undefined;
    });

    return promise;
  }

  dispose() {
    this.disposed = true;
    this.clearOfflineTimer();
    this.stopEvents?.();
    this.stopEvents = undefined;
    this.authSubscription.dispose();
    this.changes.dispose();
    this.view.dispose();
  }
}
