import * as vscode from "vscode";
import { type PresenceMember } from "@formd/shared";
import { getServerUrl, updateServerUrl } from "../config";
import type { CommandContext } from "./context";

/** Server configuration, recent list and collaborator commands. */
export function registerWorkspaceCommands(ctx: CommandContext) {
  const { register, recent, presence, sessions } = ctx;
  register("formd.connectionMenu", async () => {
    const uri = vscode.window.activeTextEditor?.document.uri;
    const entry = uri?.scheme === "formd" ? sessions.getByUri(uri) : undefined;
    if (!entry) return;

    const { status, persistenceStatus } = entry.session;

    type MenuItem = vscode.QuickPickItem & { command?: string };

    const items: MenuItem[] = [];

    if (status === "offline") {
      items.push({
        label: `$(sync) ${vscode.l10n.t("Reconnect Now")}`,
        description: vscode.l10n.t("Reconnect to the collaboration server immediately"),
        command: "formd.reconnect",
      });
    }

    if (status === "connected" && persistenceStatus === "failed") {
      items.push({
        label: `$(sync) ${vscode.l10n.t("Retry Sync")}`,
        description: vscode.l10n.t("Retry saving your changes to the server"),
        command: "formd.retrySync",
      });
    }

    if (status !== "deleted") {
      items.push(
        {
          label: `$(globe) ${vscode.l10n.t("Open in Web")}`,
          command: "formd.openInBrowser",
        },
        {
          label: `$(history) ${vscode.l10n.t("Version History")}`,
          command: "formd.versionHistory",
        },
        {
          label: `$(link) ${vscode.l10n.t("Share Document")}`,
          command: "formd.shareDocument",
        },
      );
    }

    items.push(
      {
        label: `$(export) ${vscode.l10n.t("Export Markdown")}`,
        command: "formd.exportMarkdown",
      },
      {
        label: `$(gear) ${vscode.l10n.t("Configure Server")}`,
        description: entry.key.server,
        command: "formd.configureServer",
      },
    );

    const picked = await vscode.window.showQuickPick(items, {
      title: `Formd · ${entry.key.server}`,
      placeHolder: vscode.l10n.t("Choose a Formd action"),
    });
    if (picked?.command) await vscode.commands.executeCommand(picked.command);
  });
  register("formd.clearRecent", () => recent.clear());
  register("formd.configureServer", async () => {
    const server = await vscode.window.showInputBox({
      title: vscode.l10n.t("Configure Server"),
      prompt: vscode.l10n.t("Formd server URL"),
      value: getServerUrl(),
      validateInput: (value) => {
        try {
          const url = new URL(value);

          return ["http:", "https:"].includes(url.protocol)
            ? undefined
            : vscode.l10n.t("Use an http:// or https:// URL");
        } catch {
          return vscode.l10n.t("Enter a valid server URL");
        }
      },
    });
    if (server === undefined) return;
    await updateServerUrl(server);
  });
  register("formd.showMembers", () => presence.showMembers());
  register<PresenceMember>("formd.jumpToMember", (member) => {
    if (member) presence.jumpToMember(member);
  });
  register<PresenceMember>("formd.followMember", (member) => {
    if (member) presence.jumpToMember(member, true);
  });
  register("formd.stopFollowing", () => presence.stopFollowing());
}
