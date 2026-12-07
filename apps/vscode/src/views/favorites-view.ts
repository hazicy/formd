import * as vscode from "vscode";
import { type DocumentMeta, type Folder } from "@formd/shared";
import { createDocumentTreeItem } from "./document-item";

export class FavoritesView implements vscode.TreeDataProvider<DocumentMeta>, vscode.Disposable {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  private readonly view: vscode.TreeView<DocumentMeta>;
  private docs: DocumentMeta[] = [];
  private folderNames = new Map<string, string>();

  constructor() {
    this.view = vscode.window.createTreeView("formd.favorites", {
      treeDataProvider: this,
    });
    this.sync([], []);
  }

  getChildren(): DocumentMeta[] {
    return this.docs;
  }

  getTreeItem(doc: DocumentMeta): vscode.TreeItem {
    const folderName = doc.folderId ? this.folderNames.get(doc.folderId) : undefined;

    return createDocumentTreeItem(doc, { folderName });
  }

  sync(docs: DocumentMeta[], folders: Folder[]) {
    this.folderNames = new Map(folders.map((folder) => [folder.id, folder.name]));
    this.docs = docs
      .filter((doc) => doc.isFavorited)
      .sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;

        return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
      });
    void vscode.commands.executeCommand("setContext", "formd.hasFavorites", this.docs.length > 0);
    this.changed.fire();
  }

  dispose() {
    this.view.dispose();
    this.changed.dispose();
  }
}
