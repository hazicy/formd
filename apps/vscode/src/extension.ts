import * as vscode from "vscode";
import WebSocket from "ws";
import { classifyError, FormdApi } from "@formd/client";
import { VscodeAuthManager } from "./auth";
import { registerCommands, createRegister, type CommandContext } from "./commands/index";
import { createVersionContentProvider } from "./commands/versions";
import { createProfileResolver, getServerUrl } from "./config";
import { DocumentComments } from "./collaboration/comments";
import { PresenceController } from "./collaboration/presence";
import { DraftStore } from "./documents/draft-store";
import { createFileSystemProvider } from "./documents/file-system-provider";
import { createVscodePersistence } from "./documents/persistence";
import { DocumentSessions } from "./documents/session-manager";
import { createConnectionStatus } from "./views/connection-status";
import { DocumentsView } from "./views/documents-view";
import { FavoritesView } from "./views/favorites-view";
import { RecentView } from "./views/recent-view";
import { VersionsView } from "./views/versions-view";

Object.defineProperty(globalThis, "WebSocket", {
  value: WebSocket,
  configurable: true,
});

export async function activate(context: vscode.ExtensionContext) {
  const changes = new vscode.EventEmitter<vscode.FileChangeEvent[]>();
  const output = vscode.window.createOutputChannel("Formd");
  const auth = new VscodeAuthManager(context.secrets, context.globalState);
  await auth.init();
  const getProfile = createProfileResolver(() => auth.getUser());
  const persistence = createVscodePersistence(context.globalStorageUri);
  const client = (server = getServerUrl()) =>
    new FormdApi(server, {
      user: getProfile(),
      getToken: () => auth.getToken(),
      onUnauthorized: () => void auth.handleUnauthorized(),
      persistence,
    });

  const report = (error: unknown) => {
    output.appendLine(`[${new Date().toISOString()}] ${String(error)}`);
    const raw = error instanceof Error ? error.message : String(error);
    const openLog = vscode.l10n.t("View Logs");

    let message: string;
    let primaryAction: { label: string; command: string } | undefined;

    switch (classifyError(error)) {
      case "unauthorized":
        message = vscode.l10n.t("Formd: Your session has expired. Please sign in again.");
        primaryAction = { label: vscode.l10n.t("Sign In"), command: "formd.signIn" };
        break;
      case "forbidden":
        message = vscode.l10n.t("Formd: You do not have permission to perform this action.");
        break;
      case "not_found":
        message = vscode.l10n.t("Formd: The requested document or folder was not found.");
        break;
      case "rate_limited":
        message = vscode.l10n.t("Formd: Too many requests. Please wait a moment and try again.");
        break;
      case "network":
        message = vscode.l10n.t(
          "Formd: Could not reach the server. Check your connection or server URL.",
        );
        primaryAction = {
          label: vscode.l10n.t("Configure Server"),
          command: "formd.configureServer",
        };
        break;
      default:
        message = `Formd: ${raw}`;
        break;
    }

    const buttons = primaryAction ? [primaryAction.label, openLog] : [openLog];
    void vscode.window.showErrorMessage(message, ...buttons).then((picked) => {
      if (picked === openLog) {
        output.show(true);
      } else if (primaryAction && picked === primaryAction.label) {
        void vscode.commands.executeCommand(primaryAction.command);
      }
    });
  };

  const favorites = new FavoritesView();
  const recent = new RecentView(context.globalState, () => client().baseUrl);
  const tree = new DocumentsView(
    client,
    auth,
    context.globalState,
    (server, docs, folders) => {
      favorites.sync(docs, folders);
      recent.reconcile(server, docs);
    },
    () => favorites.sync([], []),
  );
  void tree.refresh({ silent: tree.hasCache() });
  const drafts = new DraftStore(vscode.Uri.joinPath(context.globalStorageUri, "drafts").fsPath);

  const comments = new DocumentComments(() => auth.getUser()?.id);
  const sessions: DocumentSessions = new DocumentSessions(
    client,
    drafts,
    output,
    report,
    (entry) => {
      presence.attach(entry);
      comments.attach(entry);
    },
    (entry) => {
      comments.detach(entry);
      presence.detach(entry);
    },
  );
  const presence = new PresenceController(() => sessions.values());
  const versions = new VersionsView(
    client,
    sessions,
    (documentId) => tree.findDocument(documentId)?.title,
  );
  const provider = createFileSystemProvider(sessions, changes.event);

  context.subscriptions.push(
    auth,
    vscode.authentication.registerAuthenticationProvider("formd", "Formd", auth, {
      supportsMultipleAccounts: false,
    }),
    auth.onDidChangeAuth(() => {
      const profile = getProfile();

      if (profile) {
        for (const entry of sessions.values()) entry.session.setUser(profile);
      }
    }),
    sessions,
    changes,
    output,
    tree,
    favorites,
    presence,
    recent,
    versions,
    comments,
    createConnectionStatus(sessions),
    createVersionContentProvider(),
    sessions.onDidDelete((uri) => {
      changes.fire([{ type: vscode.FileChangeType.Deleted, uri }]);
      void tree.refresh();
    }),
    vscode.workspace.registerFileSystemProvider("formd", provider, {
      isCaseSensitive: true,
    }),
    vscode.workspace.onDidOpenTextDocument((document) => sessions.bind(document)),
    vscode.workspace.onDidCloseTextDocument((document) => void sessions.close(document)),
    vscode.window.onDidChangeWindowState((state) => {
      if (!state.focused) return;
      for (const entry of sessions.values()) entry.session.reconnect();
    }),
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      if (editor?.document.uri.scheme !== "formd") return;
      const key = sessions.getByUri(editor.document.uri)?.key;
      if (!key || key.server !== client().baseUrl) return;
      const doc = tree.findDocument(key.documentId);

      if (doc) {
        recent.visit(doc);
        tree.revealDocument(doc.id);
      }
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (
        event.affectsConfiguration("formd.displayName") ||
        event.affectsConfiguration("formd.cursorColor")
      ) {
        const profile = getProfile();

        if (profile) {
          for (const entry of sessions.values()) entry.session.setUser(profile);
        }
      }

      if (event.affectsConfiguration("formd.serverUrl")) {
        recent.refresh();
        void tree.refresh();
      }
    }),
  );

  for (const document of vscode.workspace.textDocuments) sessions.bind(document);

  const ctx: CommandContext = {
    auth,
    client,
    getProfile,
    sessions,
    tree,
    recent,
    versions,
    drafts,
    comments,
    presence,
    register: createRegister(context, report),
  };
  registerCommands(ctx);

  return { docs: tree, presence };
}
