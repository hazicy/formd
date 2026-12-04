import * as vscode from 'vscode';
import { randomUUID } from 'node:crypto';
import WebSocket from 'ws';
import { FormdApi } from '@formd/client';
import {
  registerCommands,
  createRegister,
  type CommandContext,
} from './commands/index.js';
import { createProfileResolver, getServerUrl } from './config.js';
import { DocumentComments } from './collaboration/comments.js';
import { PresenceController } from './collaboration/presence.js';
import { DraftStore } from './documents/draft-store.js';
import { createFileSystemProvider } from './documents/file-system-provider.js';
import { DocumentSessions } from './documents/session-manager.js';
import { createConnectionStatus } from './views/connection-status.js';
import { DocumentsView } from './views/documents-view.js';
import { RecentView } from './views/recent-view.js';

Object.defineProperty(globalThis, 'WebSocket', {
  value: WebSocket,
  configurable: true,
});

export function activate(context: vscode.ExtensionContext) {
  const changes = new vscode.EventEmitter<vscode.FileChangeEvent[]>();
  const output = vscode.window.createOutputChannel('Formd');
  const getProfile = createProfileResolver(context.globalState);
  const client = (server = getServerUrl()) =>
    new FormdApi(server, { user: getProfile() });

  const report = (error: unknown) => {
    output.appendLine(String(error));
    void vscode.window.showErrorMessage(`Formd: ${String(error)}`);
  };

  const recent = new RecentView(context.globalState, () => client().baseUrl);
  const tree = new DocumentsView(client, (server, docs) =>
    recent.reconcile(server, docs),
  );
  const drafts = new DraftStore(
    vscode.Uri.joinPath(context.globalStorageUri, 'drafts').fsPath,
  );

  const storedReactionActor = context.globalState.get<string>(
    'formd.reactionActor',
  );
  const reactionActor = storedReactionActor ?? randomUUID();
  if (!storedReactionActor)
    void context.globalState.update('formd.reactionActor', reactionActor);

  const comments = new DocumentComments(reactionActor);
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
  const provider = createFileSystemProvider(sessions, changes.event);

  context.subscriptions.push(
    sessions,
    changes,
    output,
    tree,
    presence,
    recent,
    comments,
    createConnectionStatus(sessions),
    sessions.onDidDelete((uri) => {
      changes.fire([{ type: vscode.FileChangeType.Deleted, uri }]);
      void tree.refresh();
    }),
    vscode.workspace.registerFileSystemProvider('formd', provider, {
      isCaseSensitive: true,
    }),
    vscode.workspace.onDidOpenTextDocument((document) =>
      sessions.bind(document),
    ),
    vscode.workspace.onDidCloseTextDocument(
      (document) => void sessions.close(document),
    ),
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      if (editor?.document.uri.scheme !== 'formd') return;
      const key = sessions.getByUri(editor.document.uri)?.key;
      if (!key || key.server !== client().baseUrl) return;
      const doc = tree.findDocument(key.documentId);
      if (doc) recent.visit(doc);
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (
        event.affectsConfiguration('formd.displayName') ||
        event.affectsConfiguration('formd.cursorColor')
      ) {
        for (const entry of sessions.values())
          entry.session.setUser(getProfile());
      }
      if (event.affectsConfiguration('formd.serverUrl')) {
        recent.refresh();
        void tree.refresh();
      }
    }),
  );

  for (const document of vscode.workspace.textDocuments)
    sessions.bind(document);

  const ctx: CommandContext = {
    client,
    getProfile,
    sessions,
    tree,
    recent,
    drafts,
    comments,
    presence,
    register: createRegister(context, report),
  };
  registerCommands(ctx);

  return { docs: tree, presence };
}
