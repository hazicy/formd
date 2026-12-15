import * as vscode from "vscode";
import { DocumentSessions } from "../documents/session-manager";

type StatusTone = "default" | "warning" | "error";

interface StatusPresentation {
  text: string;
  description: string;
  tone: StatusTone;
  command?: string;
  actions?: { label: string; command: string }[];
}

const connectionStates = (): Record<string, StatusPresentation> => ({
  connecting: {
    text: vscode.l10n.t("$(sync~spin) Formd Connecting"),
    description: vscode.l10n.t("Connecting to the collaboration server."),
    tone: "default",
    actions: [
      {
        label: vscode.l10n.t("Configure Server"),
        command: "formd.configureServer",
      },
    ],
  },
  offline: {
    text: vscode.l10n.t("$(cloud-offline) Formd Offline"),
    description: vscode.l10n.t("Click to reconnect now, or wait for automatic retry."),
    tone: "warning",
    command: "formd.reconnect",
    actions: [
      {
        label: vscode.l10n.t("Reconnect Now"),
        command: "formd.reconnect",
      },
      {
        label: vscode.l10n.t("Configure Server"),
        command: "formd.configureServer",
      },
      {
        label: vscode.l10n.t("Export Markdown"),
        command: "formd.exportMarkdown",
      },
    ],
  },
  deleted: {
    text: vscode.l10n.t("$(trash) Formd Document Deleted"),
    description: vscode.l10n.t("This collaborative document has been deleted."),
    tone: "error",
    actions: [
      {
        label: vscode.l10n.t("Export Markdown"),
        command: "formd.exportMarkdown",
      },
    ],
  },
  error: {
    text: vscode.l10n.t("$(warning) Formd Sync Error"),
    description: vscode.l10n.t("Back up the current text and reopen the document."),
    tone: "error",
    actions: [
      {
        label: vscode.l10n.t("Export Markdown"),
        command: "formd.exportMarkdown",
      },
    ],
  },
});

const persistenceStates = (): Record<string, StatusPresentation> => ({
  saving: {
    text: vscode.l10n.t("$(sync~spin) Formd Saving"),
    description: vscode.l10n.t("Waiting for the server to confirm persistence."),
    tone: "default",
  },
  saved: {
    text: vscode.l10n.t("$(check) Formd Synced"),
    description: vscode.l10n.t("The server confirmed your latest changes."),
    tone: "default",
    actions: [
      {
        label: vscode.l10n.t("Open in Web"),
        command: "formd.openInBrowser",
      },
      {
        label: vscode.l10n.t("Export Markdown"),
        command: "formd.exportMarkdown",
      },
    ],
  },
  failed: {
    text: vscode.l10n.t("$(warning) Formd Save Failed"),
    description: vscode.l10n.t("Click to retry saving your changes to the server."),
    tone: "error",
    command: "formd.retrySync",
    actions: [
      { label: vscode.l10n.t("Retry Sync"), command: "formd.retrySync" },
      {
        label: vscode.l10n.t("Export Markdown"),
        command: "formd.exportMarkdown",
      },
    ],
  },
});

function buildTooltip(state: StatusPresentation, server: string): vscode.MarkdownString {
  const md = new vscode.MarkdownString(undefined, true);
  md.isTrusted = true;
  md.appendMarkdown(`**${state.text}**\n\n`);
  md.appendText(state.description);
  md.appendMarkdown(`\n\n$(server) \`${server}\``);

  if (state.actions?.length) {
    md.appendMarkdown("\n\n---\n\n");
    md.appendMarkdown(
      state.actions.map((action) => `[${action.label}](command:${action.command})`).join(" · "),
    );
  }

  return md;
}

export function createConnectionStatus(sessions: DocumentSessions) {
  const item = vscode.window.createStatusBarItem(
    "formd.connection",
    vscode.StatusBarAlignment.Left,
    100,
  );
  item.name = vscode.l10n.t("Formd Collaboration Connection");

  function update() {
    const uri = vscode.window.activeTextEditor?.document.uri;
    const entry = uri?.scheme === "formd" ? sessions.getByUri(uri) : undefined;

    if (!entry) {
      item.hide();

      return;
    }

    const { status, persistenceStatus, isReadOnly } = entry.session;
    let state: StatusPresentation =
      status === "connected"
        ? isReadOnly
          ? {
              text: vscode.l10n.t("$(lock) Formd Read-Only"),
              description: vscode.l10n.t("You have read-only access to this document."),
              tone: "default",
              actions: [
                {
                  label: vscode.l10n.t("Open in Web"),
                  command: "formd.openInBrowser",
                },
                {
                  label: vscode.l10n.t("Export Markdown"),
                  command: "formd.exportMarkdown",
                },
              ],
            }
          : persistenceStates()[persistenceStatus]
        : connectionStates()[status];

    if (status === "offline" && entry.draft.available) {
      state = {
        ...state,
        text: vscode.l10n.t("$(cloud-offline) Formd Offline Draft"),
        description: vscode.l10n.t("A local draft is available while waiting to reconnect."),
      };
    }

    item.text = state.text;
    item.tooltip = buildTooltip(state, entry.key.server);
    item.command = state.command ?? "formd.connectionMenu";
    item.backgroundColor =
      state.tone === "error"
        ? new vscode.ThemeColor("statusBarItem.errorBackground")
        : state.tone === "warning"
          ? new vscode.ThemeColor("statusBarItem.warningBackground")
          : undefined;
    item.show();
  }

  const subscription = vscode.Disposable.from(
    item,
    sessions.onDidChange(update),
    vscode.window.onDidChangeActiveTextEditor(update),
  );
  update();

  return subscription;
}
