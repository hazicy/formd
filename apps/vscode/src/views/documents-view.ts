import * as vscode from "vscode";
import { ApiError, FormdApi } from "@formd/client";
import { type Folder, type DocumentMeta } from "@formd/shared";
import type { VscodeAuthManager } from "../auth";
import { formatRelativeTime } from "../utils/format";

type TreeEntry = Folder | DocumentMeta;

type DocumentsViewState = "unauthenticated" | "offline" | "ready";

const treeMime = "application/vnd.code.tree.formd.documents";

type TreeDrag = { server: string; entries: readonly TreeEntry[] };

export class DocumentsView implements vscode.TreeDataProvider<TreeEntry>, vscode.Disposable {
  private readonly changes = new vscode.EventEmitter<TreeEntry | undefined>();
  readonly onDidChangeTreeData = this.changes.event;
  private docs: DocumentMeta[] = [];
  private folders: Folder[] = [];
  private generation = 0;
  private disposed = false;
  private readonly timer: ReturnType<typeof setInterval>;
  private readonly authSubscription: vscode.Disposable;
  readonly view: vscode.TreeView<TreeEntry>;

  constructor(
    private readonly client: () => FormdApi,
    private readonly auth: VscodeAuthManager,
    private readonly onRefresh?: (server: string, docs: DocumentMeta[]) => void,
  ) {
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
    this.timer = setInterval(() => {
      if (this.view.visible && this.auth.isAuthenticated()) void this.refresh();
    }, 5000);
    this.view.onDidChangeVisibility((event) => {
      if (event.visible) void this.refresh();
    });
    this.authSubscription = this.auth.onDidChangeAuth(() => void this.refresh());
  }

  findDocument(id: string) {
    return this.docs.find((doc) => doc.id === id);
  }

  getChildren(entry?: TreeEntry): TreeEntry[] {
    if (entry && !("parentId" in entry)) return [];
    const parentId = entry?.id ?? null;

    return [
      ...this.folders.filter((folder) => folder.parentId === parentId),
      ...this.docs.filter((doc) => doc.folderId === parentId),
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

    const item = new vscode.TreeItem(doc.title, vscode.TreeItemCollapsibleState.None);
    item.id = doc.id;
    item.contextValue = "formdDocument";
    item.iconPath = new vscode.ThemeIcon("markdown");
    item.description = formatRelativeTime(doc.updatedAt);
    const tooltip = new vscode.MarkdownString(undefined, true);
    tooltip.appendMarkdown(`$(markdown) **${doc.title}**`);
    tooltip.appendMarkdown(
      `\n\n$(clock) ${vscode.l10n.t("Updated {0}", new Date(doc.updatedAt).toLocaleString(vscode.env.language))}`,
    );
    tooltip.appendMarkdown(`\n\n\`${doc.id}\``);
    item.tooltip = tooltip;
    item.command = {
      command: "formd.openDocument",
      title: vscode.l10n.t("Open Document"),
      arguments: [doc],
    };

    return item;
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
      for (const entry of drag.entries) {
        if (token.isCancellationRequested || this.client().baseUrl !== drag.server) break;

        if ("parentId" in entry) {
          const folder = folders.get(entry.id);
          if (folder && folder.parentId !== destination)
            await client.folders.update(folder.id, { parentId: destination });
        } else {
          const doc = this.findDocument(entry.id);
          if (doc && doc.folderId !== destination) await client.documents.move(doc.id, destination);
        }
      }
    } catch (error) {
      void vscode.window.showErrorMessage(`Formd: ${String(error)}`);
    } finally {
      await this.refresh();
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

  async refresh(): Promise<DocumentMeta[]> {
    const generation = ++this.generation;
    const client = this.client();
    const host = this.serverHost(client.baseUrl);

    if (!this.auth.isAuthenticated()) {
      this.docs = [];
      this.folders = [];
      this.view.description = host;
      this.view.message = undefined;
      this.setState("unauthenticated");
      this.changes.fire(undefined);

      return this.docs;
    }

    try {
      const [docs, folders] = await Promise.all([client.documents.list(), client.folders.list()]);
      if (this.disposed || generation !== this.generation) return this.docs;
      this.docs = docs;
      this.folders = folders;
      this.onRefresh?.(client.baseUrl, docs);
      const isEmpty = !docs.length && !folders.length;
      this.view.description = host;
      this.view.message = undefined;
      this.setState("ready", isEmpty);
      this.changes.fire(undefined);
    } catch (error) {
      if (!this.disposed && generation === this.generation) {
        this.docs = [];
        this.folders = [];
        this.view.message = undefined;

        if (error instanceof ApiError && error.status === 401) {
          this.view.description = undefined;
          this.setState("unauthenticated");
          void this.auth.handleUnauthorized();
        } else {
          this.view.description = vscode.l10n.t("Offline");
          this.setState("offline");
          console.error("Formd documents refresh:", error);
        }

        this.changes.fire(undefined);
      }
    }

    return this.docs;
  }

  dispose() {
    this.disposed = true;
    clearInterval(this.timer);
    this.authSubscription.dispose();
    this.changes.dispose();
    this.view.dispose();
  }
}
