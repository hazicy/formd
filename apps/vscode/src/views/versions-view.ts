import * as vscode from "vscode";
import type { FormdApi } from "@formd/client";
import type { DocumentVersionMeta } from "@formd/shared";
import { keyFromUri } from "../documents/document-key";
import type { DocumentSessions } from "../documents/session-manager";
import { formatRelativeTime } from "../utils/format";

export interface VersionTreeNode {
  server: string;
  documentId: string;
  title: string;
  isReadOnly: boolean;
  version: DocumentVersionMeta;
}

interface ActiveTarget {
  server: string;
  documentId: string;
  title: string;
  isReadOnly: boolean;
}

export class VersionsView implements vscode.TreeDataProvider<VersionTreeNode>, vscode.Disposable {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  private readonly view: vscode.TreeView<VersionTreeNode>;
  private readonly subscriptions: vscode.Disposable[] = [];
  private active?: ActiveTarget;
  private versions: DocumentVersionMeta[] = [];
  private requestId = 0;

  constructor(
    private readonly client: (server?: string) => FormdApi,
    private readonly sessions: DocumentSessions,
    private readonly resolveTitle: (documentId: string) => string | undefined,
  ) {
    this.view = vscode.window.createTreeView("formd.versions", {
      treeDataProvider: this,
    });
    this.subscriptions.push(
      this.view,
      this.changed,
      vscode.window.onDidChangeActiveTextEditor(() => this.syncFromActiveEditor()),
      this.sessions.onDidChange(() => this.syncReadOnlyState()),
    );
    this.syncFromActiveEditor();
  }

  getActiveTarget(): ActiveTarget | undefined {
    return this.active;
  }

  getChildren(): VersionTreeNode[] {
    const target = this.active;
    if (!target) return [];

    return this.versions.map((version) => ({
      server: target.server,
      documentId: target.documentId,
      title: target.title,
      isReadOnly: target.isReadOnly,
      version,
    }));
  }

  getTreeItem(node: VersionTreeNode): vscode.TreeItem {
    const { version } = node;
    const item = new vscode.TreeItem(
      `v${version.versionNumber}${version.label ? ` — ${version.label}` : ""}`,
      vscode.TreeItemCollapsibleState.None,
    );
    item.description = `${version.createdByName ? `${version.createdByName} · ` : ""}${formatRelativeTime(version.createdAt)}`;
    item.iconPath = new vscode.ThemeIcon(
      version.source === "manual"
        ? "bookmark"
        : version.source === "restore"
          ? "discard"
          : "history",
    );
    item.contextValue = node.isReadOnly ? "formd-version-readonly" : "formd-version";
    item.tooltip = new vscode.MarkdownString(
      `**v${version.versionNumber}**${version.label ? ` — ${version.label}` : ""}\n\n${version.createdByName ? `${version.createdByName} · ` : ""}${new Date(version.createdAt).toLocaleString(vscode.env.language)}`,
    );
    item.command = {
      command: "formd.openVersionDiff",
      title: vscode.l10n.t("Compare with Current"),
      arguments: [node],
    };

    return item;
  }

  async focus(target?: { server?: string; documentId: string; title: string }) {
    if (target) {
      const server = target.server ?? this.client().baseUrl;
      const session = this.sessions.get({ server, documentId: target.documentId })?.session;
      this.active = {
        server,
        documentId: target.documentId,
        title: target.title,
        isReadOnly: session?.isReadOnly ?? false,
      };
      this.view.description = target.title;
      await this.refresh();
    } else {
      this.syncFromActiveEditor();
    }

    await vscode.commands.executeCommand("formd.versions.focus");
  }

  async refresh() {
    const target = this.active;
    const currentRequest = ++this.requestId;

    if (!target) {
      this.versions = [];
      this.view.description = undefined;
      void vscode.commands.executeCommand("setContext", "formd.versionsState", "none");
      this.changed.fire();

      return;
    }

    this.view.description = target.title;
    void vscode.commands.executeCommand("setContext", "formd.versionsState", "loading");

    try {
      const list = await this.client(target.server).versions.list(target.documentId);
      if (currentRequest !== this.requestId) return;
      this.versions = list;
      void vscode.commands.executeCommand(
        "setContext",
        "formd.versionsState",
        list.length > 0 ? "ready" : "empty",
      );
      this.changed.fire();
    } catch {
      if (currentRequest !== this.requestId) return;
      this.versions = [];
      void vscode.commands.executeCommand("setContext", "formd.versionsState", "error");
      this.changed.fire();
    }
  }

  private syncReadOnlyState() {
    if (!this.active) return;
    const session = this.sessions.get({
      server: this.active.server,
      documentId: this.active.documentId,
    })?.session;
    const isReadOnly = session?.isReadOnly ?? false;

    if (this.active.isReadOnly !== isReadOnly) {
      this.active = { ...this.active, isReadOnly };
      this.changed.fire();
    }
  }

  private syncFromActiveEditor() {
    const uri = vscode.window.activeTextEditor?.document.uri;

    if (uri?.scheme === "formd-version") {
      return;
    }

    const key = uri?.scheme === "formd" ? keyFromUri(uri) : undefined;

    if (!key) {
      if (this.active) {
        this.active = undefined;
        void this.refresh();
      } else {
        void vscode.commands.executeCommand("setContext", "formd.versionsState", "none");
      }

      return;
    }

    const title =
      this.resolveTitle(key.documentId) ??
      uri!.path.split("/").at(-1)?.replace(/\.md$/i, "") ??
      key.documentId;
    const session = this.sessions.get(key)?.session;
    const next: ActiveTarget = {
      server: key.server,
      documentId: key.documentId,
      title,
      isReadOnly: session?.isReadOnly ?? false,
    };

    if (
      this.active?.server === next.server &&
      this.active?.documentId === next.documentId &&
      this.active?.title === next.title
    ) {
      this.syncReadOnlyState();

      return;
    }

    this.active = next;
    void this.refresh();
  }

  dispose() {
    for (const sub of this.subscriptions) sub.dispose();
  }
}
