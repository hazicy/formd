import * as vscode from "vscode";
import { type FormdApi } from "@formd/client";
import { type DocumentMeta, type PresenceUser } from "@formd/shared";
import type { VscodeAuthManager } from "../auth";
import type { DocumentComments } from "../collaboration/comments";
import type { DocumentsView } from "../views/documents-view";
import type { DocumentSessions } from "../documents/session-manager";
import type { DraftStore } from "../documents/draft-store";
import type { PresenceController } from "../collaboration/presence";
import type { RecentView } from "../views/recent-view";
import type { VersionsView } from "../views/versions-view";

export interface CommandContext {
  auth: VscodeAuthManager;
  client: (server?: string) => FormdApi;
  getProfile: () => PresenceUser | undefined;
  sessions: DocumentSessions;
  tree: DocumentsView;
  recent: RecentView;
  versions: VersionsView;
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
