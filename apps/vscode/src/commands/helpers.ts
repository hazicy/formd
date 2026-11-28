import * as vscode from 'vscode';
import { type FormdApi } from '@formd/client';
import { markdownFilename, type DocumentMeta } from '@formd/shared';
import { folderPath } from '../views/folder-picker.js';
import { documentUri, type DocumentKey } from '../documents/document-key.js';
import type { CommandContext } from './context.js';

/** Returns the given document, or asks the user to pick one. */
export async function choose(
  ctx: CommandContext,
  doc: DocumentMeta | undefined,
  target: FormdApi,
): Promise<DocumentMeta | undefined> {
  if (doc?.id) return doc;
  const recentOrder = new Map(
    ctx.recent.getChildren().map((entry, index) => [entry.id, index]),
  );
  const [docs, folders] = await Promise.all([
    target.list(),
    target.listFolders(),
  ]);
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  docs.sort(
    (a, b) =>
      (recentOrder.get(a.id) ?? recentOrder.size) -
      (recentOrder.get(b.id) ?? recentOrder.size),
  );
  const picked = await vscode.window.showQuickPick(
    docs.map((doc) => ({
      label: doc.title,
      description:
        folderPath(byId, doc.folderId)
          .map((folder) => folder.name)
          .join(' / ') || vscode.l10n.t('Root'),
      doc,
    })),
    {
      placeHolder: vscode.l10n.t(
        'Search Formd documents by title or folder path',
      ),
      matchOnDescription: true,
    },
  );
  return picked?.doc;
}

export async function openDocument(
  ctx: CommandContext,
  key: DocumentKey,
  filename: string,
) {
  // Keep the displayed filename stable while a document is open.
  const uri = ctx.sessions.get(key)?.uri ?? documentUri(key, filename);
  const document = await vscode.workspace.openTextDocument(uri);
  ctx.sessions.bind(document);
  await vscode.window.showTextDocument(document);
  return uri;
}

export async function openMeta(
  ctx: CommandContext,
  doc: DocumentMeta,
  server: string,
) {
  const uri = await openDocument(
    ctx,
    { server, documentId: doc.id },
    markdownFilename(doc.title),
  );
  if (server === ctx.client().baseUrl) ctx.recent.visit(doc);
  return uri;
}
