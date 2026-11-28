import {
  registerCommands,
  createRegister,
  type CommandContext,
} from './commands/index.js';
import * as vscode from 'vscode';
import { randomUUID } from 'node:crypto';
import WebSocket from 'ws';
import {
  FormdClient,
  createGuestUser,
  validPresenceUser,
  type PresenceUser,
} from '@formd/client';
import { RecentView } from './recent-view.js';
import { DocumentsView } from './documents-view.js';
import { PresenceController } from './presence.js';
import { DocumentSessions } from './documents/session-manager.js';
import { createFileSystemProvider } from './documents/file-system-provider.js';
import { DraftStore } from './documents/draft-store.js';
import { DocumentComments } from './comments.js';
import { createConnectionStatus } from './connection-status.js';
Object.defineProperty(globalThis, 'WebSocket', {
  value: WebSocket,
  configurable: true,
});
export function activate(context: vscode.ExtensionContext) {
  const changes = new vscode.EventEmitter<vscode.FileChangeEvent[]>();
  const output = vscode.window.createOutputChannel('Formd');
  const stored = context.globalState.get<PresenceUser>('formd.profile');
  const profile = validPresenceUser(stored)
    ? stored
    : createGuestUser('vscode');
  void context.globalState.update('formd.profile', profile);
  function getProfile(): PresenceUser {
    const config = vscode.workspace.getConfiguration('formd');
    return {
      ...profile,
      name:
        config.get<string>('displayName')?.trim().slice(0, 48) || profile.name,
      color: /^#[0-9a-fA-F]{6}$/.test(config.get<string>('cursorColor') || '')
        ? config.get<string>('cursorColor')!
        : profile.color,
      client: 'vscode',
    };
  }
  const client = (
    server = vscode.workspace
      .getConfiguration('formd')
      .get('serverUrl', 'http://localhost:3001'),
  ) => new FormdClient(server, getProfile());
  const recent = new RecentView(context.globalState, () => client().baseUrl);
  const tree = new DocumentsView(client, (server, docs) =>
    recent.reconcile(server, docs),
  );
  function report(error: unknown) {
    output.appendLine(String(error));
    void vscode.window.showErrorMessage(`Formd: ${String(error)}`);
  }
  const drafts = new DraftStore(
    vscode.Uri.joinPath(context.globalStorageUri, 'drafts').fsPath,
    vscode.Uri.joinPath(
      context.globalStorageUri,
      '..',
      'typo-local.typo-vscode',
      'drafts',
    ).fsPath,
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
  );
  context.subscriptions.push(
    vscode.workspace.registerFileSystemProvider('formd', provider, {
      isCaseSensitive: true,
    }),
  );
  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument((document) =>
      sessions.bind(document),
    ),
  );
  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      if (editor?.document.uri.scheme !== 'formd') return;
      const key = sessions.getByUri(editor.document.uri)?.key;
      if (!key || key.server !== client().baseUrl) return;
      const doc = tree.findDocument(key.documentId);
      if (doc) recent.visit(doc);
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
  registerCommands(ctx, context);
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (
        event.affectsConfiguration('formd.displayName') ||
        event.affectsConfiguration('formd.cursorColor')
      )
        for (const entry of sessions.values())
          entry.session.setUser(getProfile());
      if (event.affectsConfiguration('formd.serverUrl')) {
        recent.refresh();
        void tree.refresh();
      }
    }),
  );
  context.subscriptions.push(
    vscode.workspace.onDidCloseTextDocument(
      (document) => void sessions.close(document),
    ),
  );
  return { docs: tree, presence };
}
