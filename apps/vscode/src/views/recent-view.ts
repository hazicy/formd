import * as vscode from 'vscode';
import { type DocumentMeta } from '@formd/shared';
import { formatRelativeTime } from './documents-view.js';

type RecentDocument = DocumentMeta & { visitedAt: number };

export class RecentView
  implements vscode.TreeDataProvider<RecentDocument>, vscode.Disposable
{
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  private readonly view: vscode.TreeView<RecentDocument>;
  private records: Record<string, RecentDocument[]>;

  constructor(
    private readonly state: vscode.Memento,
    private readonly server: () => string,
  ) {
    this.records = state.get('formd.recentDocuments', {});
    this.view = vscode.window.createTreeView('formd.recent', {
      treeDataProvider: this,
    });
    this.refresh();
  }

  private get key() {
    return this.server().replace(/\/+$/, '');
  }

  getChildren(): RecentDocument[] {
    return this.records[this.key] ?? [];
  }

  getTreeItem(doc: RecentDocument): vscode.TreeItem {
    const item = new vscode.TreeItem(doc.title);
    item.id = doc.id;
    item.contextValue = 'formdDocument';
    item.iconPath = new vscode.ThemeIcon('markdown');
    item.description = formatRelativeTime(doc.visitedAt);
    const tooltip = new vscode.MarkdownString(undefined, true);
    tooltip.appendMarkdown(`$(markdown) **${doc.title}**`);
    tooltip.appendMarkdown(
      `\n\n$(history) ${vscode.l10n.t('Visited {0}', new Date(doc.visitedAt).toLocaleString(vscode.env.language))}`,
    );
    item.tooltip = tooltip;
    item.command = {
      command: 'formd.openDocument',
      title: vscode.l10n.t('Open Document'),
      arguments: [doc],
    };
    return item;
  }

  visit(doc: DocumentMeta) {
    this.records[this.key] = [
      { ...doc, visitedAt: Date.now() },
      ...this.getChildren().filter((item) => item.id !== doc.id),
    ].slice(0, 20);
    this.save();
  }

  reconcile(server: string, docs: DocumentMeta[]) {
    const key = server.replace(/\/+$/, '');
    const byId = new Map(docs.map((doc) => [doc.id, doc]));
    this.records[key] = (this.records[key] ?? [])
      .filter((doc) => byId.has(doc.id))
      .map((doc) => ({ ...doc, ...byId.get(doc.id)! }));
    this.save();
  }

  clear() {
    this.records[this.key] = [];
    this.save();
  }

  refresh() {
    const hasRecent = this.getChildren().length > 0;
    this.view.message = undefined;
    void vscode.commands.executeCommand('setContext', 'formd.hasRecent', hasRecent);
    this.changed.fire();
  }

  private save() {
    this.refresh();
    void this.state
      .update('formd.recentDocuments', this.records)
      .then(undefined, (error) => console.error('Formd recent docs:', error));
  }

  dispose() {
    this.view.dispose();
    this.changed.dispose();
  }
}
