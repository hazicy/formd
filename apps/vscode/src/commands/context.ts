import * as vscode from 'vscode';
import type { DocumentMeta, FormdClient, PresenceUser } from '@formd/client';
import type { DocumentComments } from '../comments.js';
import type { DocumentsView } from '../documents-view.js';
import type { DocumentSessions } from '../documents/session-manager.js';
import type { DraftStore } from '../documents/draft-store.js';
import type { PresenceController } from '../presence.js';
import type { RecentView } from '../recent-view.js';

export interface CommandContext {
  client: (server?: string) => FormdClient;
  getProfile: () => PresenceUser;
  sessions: DocumentSessions;
  tree: DocumentsView;
  recent: RecentView;
  drafts: DraftStore;
  comments: DocumentComments;
  presence: PresenceController;
  register: <T = DocumentMeta>(
    name: string,
    fn: (item?: T) => Promise<unknown>,
  ) => void;
}

export function createRegister(
  context: vscode.ExtensionContext,
  report: (error: unknown) => void,
): CommandContext['register'] {
  return (name, fn) => {
    context.subscriptions.push(
      vscode.commands.registerCommand(name, (item?) => fn(item).catch(report)),
    );
  };
}
