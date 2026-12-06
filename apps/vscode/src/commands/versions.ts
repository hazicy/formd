import * as vscode from "vscode";
import { markdownFilename } from "@formd/shared";
import { documentUri } from "../documents/document-key";
import { formatRelativeTime } from "../utils/format";
import type { CommandContext } from "./context";
import { choose } from "./helpers";

const VERSION_SCHEME = "formd-version";
const versionContents = new Map<string, string>();

export function createVersionContentProvider(): vscode.Disposable {
  return vscode.workspace.registerTextDocumentContentProvider(VERSION_SCHEME, {
    provideTextDocumentContent(uri: vscode.Uri): string {
      return versionContents.get(uri.toString()) ?? "";
    },
  });
}

export function registerVersionCommands(ctx: CommandContext) {
  const { register, client } = ctx;

  register("formd.createVersion", async (doc) => {
    const target = client();
    const selected = await choose(ctx, doc, target);
    if (!selected) return;
    const label = await vscode.window.showInputBox({
      title: vscode.l10n.t("Save Version Snapshot"),
      prompt: vscode.l10n.t("Optional label for this version"),
    });
    if (label === undefined) return;
    const created = await target.versions.create(selected.id, label.trim() || undefined);
    void vscode.window.showInformationMessage(
      vscode.l10n.t("Saved version v{0}.", created.versionNumber),
    );
  });

  register("formd.versionHistory", async (doc) => {
    const target = client();
    const selected = await choose(ctx, doc, target);
    if (!selected) return;
    const versions = await target.versions.list(selected.id);

    if (!versions.length) {
      void vscode.window.showInformationMessage(vscode.l10n.t("No version history yet."));

      return;
    }

    const picked = await vscode.window.showQuickPick(
      versions.map((v) => ({
        label: `v${v.versionNumber}${v.label ? ` — ${v.label}` : ""}`,
        description: `${v.createdByName ? `${v.createdByName} · ` : ""}${formatRelativeTime(v.createdAt)}`,
        version: v,
      })),
      { title: vscode.l10n.t("Version History: {0}", selected.title) },
    );
    if (!picked) return;
    const detail = await target.versions.get(selected.id, picked.version.id);
    const filename = markdownFilename(selected.title);
    const versionUri = vscode.Uri.from({
      scheme: VERSION_SCHEME,
      path: `/${selected.id}/v${detail.versionNumber}-${filename}`,
    });
    versionContents.set(versionUri.toString(), detail.content);
    const liveUri = documentUri({ server: target.baseUrl, documentId: selected.id }, filename);
    await vscode.commands.executeCommand(
      "vscode.diff",
      versionUri,
      liveUri,
      `${selected.title} (v${detail.versionNumber} ↔ Current)`,
    );
    const restoreLabel = vscode.l10n.t("Restore v{0}", detail.versionNumber);
    const choice = await vscode.window.showInformationMessage(
      vscode.l10n.t("Comparing v{0} with current document.", detail.versionNumber),
      restoreLabel,
    );

    if (choice === restoreLabel) {
      await target.versions.restore(selected.id, detail.id);
      void vscode.window.showInformationMessage(
        vscode.l10n.t("Restored to v{0}.", detail.versionNumber),
      );
    }
  });
}
