import * as vscode from 'vscode';
import { FormdApi } from '@formd/client';
import { type Folder, type DocumentMeta } from '@formd/shared';

type TreeEntry = Folder | DocumentMeta;
const treeMime = 'application/vnd.code.tree.formd.documents';
type TreeDrag = { server: string; entries: readonly TreeEntry[] };

export function formatRelativeTime(timestamp: number | string): string {
  const ms = typeof timestamp === 'number' ? timestamp : Date.parse(timestamp);
  if (Number.isNaN(ms)) return '';
  const diffSec = Math.round((ms - Date.now()) / 1000);
  const absSec = Math.abs(diffSec);
  const rtf = new Intl.RelativeTimeFormat(vscode.env.language, {
    style: 'short',
    numeric: 'auto',
  });
  if (absSec < 60) return rtf.format(0, 'second');
  if (absSec < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
  if (absSec < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
  if (absSec < 2592000) return rtf.format(Math.round(diffSec / 86400), 'day');
  return new Date(ms).toLocaleDateString(vscode.env.language, {
    month: 'short',
    day: 'numeric',
  });
}

export class DocumentsView
  implements vscode.TreeDataProvider<TreeEntry>, vscode.Disposable
{
  private readonly changes = new vscode.EventEmitter<TreeEntry | undefined>();
  readonly onDidChangeTreeData = this.changes.event;
  private docs: DocumentMeta[] = [];
  private folders: Folder[] = [];
  private generation = 0;
  private disposed = false;
  private readonly timer: ReturnType<typeof setInterval>;
  readonly view: vscode.TreeView<TreeEntry>;

  constructor(
    private readonly client: () => FormdApi,
    private readonly onRefresh?: (server: string, docs: DocumentMeta[]) => void,
  ) {
    this.view = vscode.window.createTreeView('formd.documents', {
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
      if (this.view.visible) void this.refresh();
    }, 5000);
    this.view.onDidChangeVisibility((event) => {
      if (event.visible) void this.refresh();
    });
    void this.refresh();
  }
  findDocument(id: string) {
    return this.docs.find((doc) => doc.id === id);
  }

  getChildren(entry?: TreeEntry): TreeEntry[] {
    if (entry && !('parentId' in entry)) return [];
    const parentId = entry?.id ?? null;
    return [
      ...this.folders.filter((folder) => folder.parentId === parentId),
      ...this.docs.filter((doc) => doc.folderId === parentId),
    ];
  }

  getTreeItem(doc: TreeEntry): vscode.TreeItem {
    if ('parentId' in doc) {
      const item = new vscode.TreeItem(
        doc.name,
        vscode.TreeItemCollapsibleState.Collapsed,
      );
      const count =
        this.folders.filter((f) => f.parentId === doc.id).length +
        this.docs.filter((d) => d.folderId === doc.id).length;
      item.id = `folder:${doc.id}`;
      item.contextValue = 'formdFolder';
      item.iconPath = vscode.ThemeIcon.Folder;
      if (count > 0) item.description = String(count);
      const tooltip = new vscode.MarkdownString(undefined, true);
      tooltip.appendMarkdown(`$(folder) **${doc.name}**`);
      tooltip.appendMarkdown(
        `\n\n${vscode.l10n.t('{0} items', count)}`,
      );
      item.tooltip = tooltip;
      return item;
    }
    const item = new vscode.TreeItem(
      doc.title,
      vscode.TreeItemCollapsibleState.None,
    );
    item.id = doc.id;
    item.contextValue = 'formdDocument';
    item.iconPath = new vscode.ThemeIcon('markdown');
    item.description = formatRelativeTime(doc.updatedAt);
    const tooltip = new vscode.MarkdownString(undefined, true);
    tooltip.appendMarkdown(`$(markdown) **${doc.title}**`);
    tooltip.appendMarkdown(
      `\n\n$(clock) ${vscode.l10n.t('Updated {0}', new Date(doc.updatedAt).toLocaleString(vscode.env.language))}`,
    );
    tooltip.appendMarkdown(`\n\n\`${doc.id}\``);
    item.tooltip = tooltip;
    item.command = {
      command: 'formd.openDocument',
      title: vscode.l10n.t('Open Document'),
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
    if (!drag || drag.server !== client.baseUrl || (target && !('parentId' in target)))
      return;

    const destination = target?.id ?? null;
    const folders = new Map(this.folders.map((folder) => [folder.id, folder]));
    const ancestors = new Set<string>();
    for (let id = destination; id !== null; ) {
      const folder = folders.get(id);
      if (!folder || ancestors.has(id)) return;
      ancestors.add(id);
      id = folder.parentId;
    }
    if (drag.entries.some((entry) => 'parentId' in entry && ancestors.has(entry.id))) {
      void vscode.window.showWarningMessage(
        vscode.l10n.t('Cannot move a folder into itself or one of its subfolders.'),
      );
      return;
    }

    try {
      for (const entry of drag.entries) {
        if (token.isCancellationRequested || this.client().baseUrl !== drag.server) break;
        if ('parentId' in entry) {
          const folder = folders.get(entry.id);
          if (folder && folder.parentId !== destination)
            await client.updateFolder(folder.id, { parentId: destination });
        } else {
          const doc = this.findDocument(entry.id);
          if (doc && doc.folderId !== destination)
            await client.move(doc.id, destination);
        }
      }
    } catch (error) {
      void vscode.window.showErrorMessage(`Formd: ${String(error)}`);
    } finally {
      await this.refresh();
    }
  }

  async refresh(): Promise<DocumentMeta[]> {
    const generation = ++this.generation;
    const client = this.client();
    try {
      const [docs, folders] = await Promise.all([
        client.list(),
        client.listFolders(),
      ]);
      if (this.disposed || generation !== this.generation) return this.docs;
      this.docs = docs;
      this.folders = folders;
      this.onRefresh?.(client.baseUrl, docs);
      const isEmpty = !docs.length && !folders.length;
      this.view.description = undefined;
      this.view.message = undefined;
      void vscode.commands.executeCommand('setContext', 'formd.connected', true);
      void vscode.commands.executeCommand('setContext', 'formd.disconnected', false);
      void vscode.commands.executeCommand('setContext', 'formd.empty', isEmpty);
      this.changes.fire(undefined);
    } catch (error) {
      if (!this.disposed && generation === this.generation) {
        this.docs = [];
        this.folders = [];
        this.view.description = vscode.l10n.t('Offline');
        this.view.message = undefined;
        void vscode.commands.executeCommand('setContext', 'formd.connected', false);
        void vscode.commands.executeCommand('setContext', 'formd.disconnected', true);
        void vscode.commands.executeCommand('setContext', 'formd.empty', false);
        this.changes.fire(undefined);
        console.error('Formd documents refresh:', error);
      }
    }
    return this.docs;
  }
  dispose() {
    this.disposed = true;
    clearInterval(this.timer);
    this.changes.dispose();
    this.view.dispose();
  }
}
