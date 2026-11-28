import * as vscode from 'vscode';
import { FormdApi } from '@formd/client';
import { type Folder, type DocumentMeta } from '@formd/shared';

type TreeEntry = Folder | DocumentMeta;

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
      item.id = `folder:${doc.id}`;
      item.contextValue = 'formdFolder';
      item.iconPath = vscode.ThemeIcon.Folder;
      return item;
    }
    const item = new vscode.TreeItem(
      doc.title,
      vscode.TreeItemCollapsibleState.None,
    );
    item.id = doc.id;
    item.contextValue = 'formdDocument';
    item.iconPath = new vscode.ThemeIcon('markdown');
    item.tooltip = vscode.l10n.t(
      '{0}\nUpdated {1}\n{2}',
      doc.title,
      new Date(doc.updatedAt).toLocaleString(vscode.env.language),
      doc.id,
    );
    item.command = {
      command: 'formd.openDocument',
      title: vscode.l10n.t('Open Document'),
      arguments: [doc],
    };
    return item;
  }
  async refresh(): Promise<DocumentMeta[]> {
    const generation = ++this.generation;
    const client = this.client();
    try {
      this.view.description = new URL(client.baseUrl).host;
      const [docs, folders] = await Promise.all([
        client.list(),
        client.listFolders(),
      ]);
      if (this.disposed || generation !== this.generation) return this.docs;
      this.docs = docs;
      this.folders = folders;
      this.onRefresh?.(client.baseUrl, docs);
      this.view.message =
        docs.length || folders.length
          ? undefined
          : vscode.l10n.t('No documents yet. Click + to create one.');
      this.changes.fire(undefined);
    } catch (error) {
      if (!this.disposed && generation === this.generation) {
        this.view.message = vscode.l10n.t(
          'Could not connect to the server: {0}. Start the backend or configure its URL, then refresh.',
          String(error),
        );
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
