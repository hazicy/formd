import * as vscode from "vscode";
import { markdownFilename } from "@formd/shared";
import { documentUri } from "../documents/document-key";
import { formatRelativeTime } from "../utils/format";
import type { CommandContext } from "./context";
import { choose } from "./helpers";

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
  const { register, client } = ctx;

  register("formd.restoreVersion", async (uri?: vscode.Uri) => {
    const versionUri = resolveVersionUri(uri);
    const meta = versionUri ? versionMeta.get(versionUri.toString()) : undefined;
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
    void vscode.window.showInformationMessage(
      vscode.l10n.t("Restored to v{0}.", meta.versionNumber),
    );
  });

  register("formd.createVersion", async (doc) => {
    const target = client();
    const selected = await choose(ctx, doc, target);
    if (!selected) return;
    const label = await vscode.window.showInputBox({
      title: vscode.l10n.t("Save Version Snapshot"),
      prompt: vscode.l10n.t("Optional label for this version"),
    });
    if (label === undefined) return;
    const created = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Window,
        title: vscode.l10n.t("Saving version snapshot…"),
      },
      () => target.versions.create(selected.id, label.trim() || undefined),
    );
    void vscode.window.showInformationMessage(
      vscode.l10n.t("Saved version v{0}.", created.versionNumber),
    );
  });

  register("formd.versionHistory", async (doc) => {
    const target = client();
    const selected = await choose(ctx, doc, target);
    if (!selected) return;

    const versions = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Window,
        title: vscode.l10n.t("Loading version history…"),
      },
      () => target.versions.list(selected.id),
    );

    if (!versions.length) {
      const saveLabel = vscode.l10n.t("Save Version Snapshot");
      const action = await vscode.window.showInformationMessage(
        vscode.l10n.t("No version history yet."),
        saveLabel,
      );

      if (action === saveLabel) {
        await vscode.commands.executeCommand("formd.createVersion", selected);
      }

      return;
    }

    const picked = await vscode.window.showQuickPick(
      versions.map((v) => ({
        label: `v${v.versionNumber}${v.label ? ` — ${v.label}` : ""}`,
        description: `${v.createdByName ? `${v.createdByName} · ` : ""}${formatRelativeTime(v.createdAt)}`,
        version: v,
      })),
      {
        title: vscode.l10n.t("Version History: {0}", selected.title),
        placeHolder: vscode.l10n.t("Select a version to compare with current"),
      },
    );

    if (!picked) return;
    const detail = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Window,
        title: vscode.l10n.t("Loading v{0}…", picked.version.versionNumber),
      },
      () => target.versions.get(selected.id, picked.version.id),
    );
    const filename = markdownFilename(selected.title);
    const versionUri = vscode.Uri.from({
      scheme: VERSION_SCHEME,
      path: `/${selected.id}/v${detail.versionNumber}-${filename}`,
    });
    versionContents.set(versionUri.toString(), detail.content);
    versionMeta.set(versionUri.toString(), {
      server: target.baseUrl,
      documentId: selected.id,
      versionId: detail.id,
      versionNumber: detail.versionNumber,
      title: selected.title,
    });
    const liveUri = documentUri({ server: target.baseUrl, documentId: selected.id }, filename);
    await vscode.commands.executeCommand(
      "vscode.diff",
      versionUri,
      liveUri,
      `${selected.title} (v${detail.versionNumber} ↔ Current)`,
    );
  });
}
