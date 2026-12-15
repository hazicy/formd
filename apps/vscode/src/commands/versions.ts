import * as vscode from "vscode";
import { markdownFilename } from "@formd/shared";
import { documentUri } from "../documents/document-key";
import type { VersionTreeNode } from "../views/versions-view";
import type { CommandContext } from "./context";

const VERSION_SCHEME = "formd-version";
const versionContents = new Map<string, string>();
const versionMeta = new Map<
  string,
  {
    server: string;
    documentId: string;
    versionId: string;
    versionNumber: number;
    title: string;
  }
>();

export function createVersionContentProvider(): vscode.Disposable {
  return vscode.workspace.registerTextDocumentContentProvider(VERSION_SCHEME, {
    provideTextDocumentContent(uri: vscode.Uri): string {
      return versionContents.get(uri.toString()) ?? "";
    },
  });
}

function resolveVersionUri(uri?: vscode.Uri): vscode.Uri | undefined {
  if (uri?.scheme === VERSION_SCHEME) return uri;
  const active = vscode.window.activeTextEditor?.document.uri;
  if (active?.scheme === VERSION_SCHEME) return active;
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;

  if (input instanceof vscode.TabInputTextDiff && input.original.scheme === VERSION_SCHEME) {
    return input.original;
  }

  return undefined;
}

export function registerVersionCommands(ctx: CommandContext) {
  const { register, client, versions } = ctx;

  register<VersionTreeNode>("formd.openVersionDiff", async (node) => {
    if (!node) return;
    const target = client(node.server);
    const detail = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Window,
        title: vscode.l10n.t("Loading v{0}…", node.version.versionNumber),
      },
      () => target.versions.get(node.documentId, node.version.id),
    );
    const filename = markdownFilename(node.title);
    const versionUri = vscode.Uri.from({
      scheme: VERSION_SCHEME,
      path: `/v${detail.versionNumber}-${filename}`,
      query: `id=${encodeURIComponent(node.documentId)}`,
    });
    versionContents.set(versionUri.toString(), detail.content);
    versionMeta.set(versionUri.toString(), {
      server: target.baseUrl,
      documentId: node.documentId,
      versionId: detail.id,
      versionNumber: detail.versionNumber,
      title: node.title,
    });
    const key = { server: target.baseUrl, documentId: node.documentId };
    const folderSegments =
      target.baseUrl === client().baseUrl
        ? ctx.tree.getFolderSegments(ctx.tree.findDocument(node.documentId)?.folderId ?? null)
        : [];
    const liveUri = ctx.sessions.get(key)?.uri ?? documentUri(key, filename, folderSegments);
    await vscode.commands.executeCommand(
      "vscode.diff",
      versionUri,
      liveUri,
      `${node.title} (v${detail.versionNumber} ↔ Current)`,
    );
  });

  register<vscode.Uri | VersionTreeNode>("formd.restoreVersion", async (arg) => {
    let meta:
      | {
          server: string;
          documentId: string;
          versionId: string;
          versionNumber: number;
          title: string;
        }
      | undefined;

    if (arg && !(arg instanceof vscode.Uri) && "version" in arg) {
      meta = {
        server: arg.server,
        documentId: arg.documentId,
        versionId: arg.version.id,
        versionNumber: arg.version.versionNumber,
        title: arg.title,
      };
    } else {
      const versionUri = resolveVersionUri(arg instanceof vscode.Uri ? arg : undefined);
      meta = versionUri ? versionMeta.get(versionUri.toString()) : undefined;
    }

    if (!meta) return;
    const restoreLabel = vscode.l10n.t("Restore v{0}", meta.versionNumber);
    const choice = await vscode.window.showWarningMessage(
      vscode.l10n.t("Restore “{0}” to v{1}?", meta.title, meta.versionNumber),
      { modal: true },
      restoreLabel,
    );
    if (choice !== restoreLabel) return;
    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: vscode.l10n.t("Restoring v{0}…", meta.versionNumber),
      },
      () => client(meta.server).versions.restore(meta.documentId, meta.versionId),
    );
    void versions.refresh();
    void vscode.window.showInformationMessage(
      vscode.l10n.t("Restored to v{0}.", meta.versionNumber),
    );
  });

  register("formd.versionHistory", async (doc) => {
    if (doc) {
      await versions.focus({
        server: client().baseUrl,
        documentId: doc.id,
        title: doc.title,
      });

      return;
    }

    await versions.focus();
  });

  register("formd.refreshVersions", async () => {
    await versions.refresh();
  });
}
