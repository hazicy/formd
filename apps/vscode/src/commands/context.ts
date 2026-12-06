import * as vscode from "vscode";
import { type FormdApi } from "@formd/client";
import { type DocumentMeta, type PresenceUser } from "@formd/shared";
import type { AuthManager } from "../auth.js";
import type { DocumentComments } from "../collaboration/comments.js";
import type { DocumentsView } from "../views/documents-view.js";
import type { DocumentSessions } from "../documents/session-manager.js";
import type { DraftStore } from "../documents/draft-store.js";
import type { PresenceController } from "../collaboration/presence.js";
import type { RecentView } from "../views/recent-view.js";

export interface CommandContext {
  auth: AuthManager;
  client: (server?: string) => FormdApi;
  getProfile: () => PresenceUser | undefined;
  sessions: DocumentSessions;
  tree: DocumentsView;
  recent: RecentView;
  drafts: DraftStore;
  comments: DocumentComments;
  presence: PresenceController;
  register: <T = DocumentMeta>(name: string, fn: (item?: T) => unknown) => void;
}

export function createRegister(
  context: vscode.ExtensionContext,
  report: (error: unknown) => void,
): CommandContext["register"] {
  return (name, fn) => {
    context.subscriptions.push(
      vscode.commands.registerCommand(name, (item?) =>
        Promise.resolve()
          .then(() => fn(item))
          .catch(report),
      ),
    );
  };
}
