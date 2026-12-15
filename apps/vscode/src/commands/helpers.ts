import * as vscode from "vscode";
import { type FormdApi } from "@formd/client";
import { markdownFilename, type DocumentMeta, type Folder } from "@formd/shared";
import { folderPath } from "../utils/format";
import { documentUri, type DocumentKey } from "../documents/document-key";
import type { CommandContext } from "./context";

type DocPickItem = vscode.QuickPickItem & { doc?: DocumentMeta };

function buildDocumentPickItems(
  docs: DocumentMeta[],
  folders: Folder[],
  recentOrder: Map<string, number>,
): DocPickItem[] {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const sorted = [...docs].sort(
    (a, b) =>
      (recentOrder.get(a.id) ?? recentOrder.size) - (recentOrder.get(b.id) ?? recentOrder.size),
  );
  const recentItems: DocPickItem[] = [];
  const otherItems: DocPickItem[] = [];

  for (const item of sorted) {
    const entry: DocPickItem = {
      label: `$(markdown) ${item.title}`,
      description:
        folderPath(byId, item.folderId)
          .map((folder) => folder.name)
          .join(" / ") || vscode.l10n.t("Root"),
      doc: item,
    };
    if (recentOrder.has(item.id)) recentItems.push(entry);
    else otherItems.push(entry);
  }

  const items: DocPickItem[] = [];

  if (recentItems.length) {
    items.push({
      label: vscode.l10n.t("Recently Opened"),
      kind: vscode.QuickPickItemKind.Separator,
    });
    items.push(...recentItems);
  }

  if (otherItems.length) {
    if (recentItems.length) {
      items.push({
        label: vscode.l10n.t("All Documents"),
        kind: vscode.QuickPickItemKind.Separator,
      });
    }

    items.push(...otherItems);
  }

  return items;
}

/** Returns the given document, the active Formd editor document, or asks the user to pick one. */
export async function choose(
  ctx: CommandContext,
  doc: DocumentMeta | undefined,
  target: FormdApi,
  options?: { preferActive?: boolean },
): Promise<DocumentMeta | undefined> {
  if (doc?.id) return doc;

  if (options?.preferActive !== false) {
    const uri = vscode.window.activeTextEditor?.document.uri;

    if (uri?.scheme === "formd") {
      const key = ctx.sessions.getByUri(uri)?.key;

      if (key && key.server === target.baseUrl) {
        const active = ctx.tree.findDocument(key.documentId);
        if (active) return active;
      }
    }
  }

  const recentOrder = new Map(ctx.recent.getChildren().map((entry, index) => [entry.id, index]));
  const cached = ctx.tree.getCached(target.baseUrl);

  const qp = vscode.window.createQuickPick<DocPickItem>();
  qp.title = vscode.l10n.t("Open Formd Document");
  qp.placeholder = cached
    ? vscode.l10n.t("Search Formd documents by title or folder path")
    : vscode.l10n.t("Loading documents…");
  qp.matchOnDescription = true;

  if (cached) {
    qp.items = buildDocumentPickItems(cached.docs, cached.folders, recentOrder);
  }

  let disposed = false;
  let fetchError: unknown;

  const picked = await new Promise<DocumentMeta | undefined>((resolve) => {
    let settled = false;

    const finish = (value: DocumentMeta | undefined) => {
      if (settled) return;
      settled = true;
      disposed = true;
      qp.dispose();
      resolve(value);
    };

    qp.onDidAccept(() => {
      const selected = qp.selectedItems[0];
      if (!selected?.doc) return;
      finish(selected.doc);
    });

    qp.onDidHide(() => finish(undefined));

    qp.busy = true;
    qp.show();

    void Promise.all([target.documents.list(), target.folders.list()])
      .then(([docs, folders]) => {
        if (disposed) return;
        qp.items = buildDocumentPickItems(docs, folders, recentOrder);
        qp.placeholder = vscode.l10n.t("Search Formd documents by title or folder path");
        qp.busy = false;
      })
      .catch((error) => {
        if (disposed) return;
        qp.busy = false;

        if (!cached) {
          fetchError = error;
          finish(undefined);
        }
      });
  });

  if (fetchError) throw fetchError;

  return picked;
}

export async function openDocument(
  ctx: CommandContext,
  key: DocumentKey,
  filename: string,
  folderSegments: string[] = [],
) {
  // Keep the displayed filename stable while a document is open.
  const uri = ctx.sessions.get(key)?.uri ?? documentUri(key, filename, folderSegments);
  const document = await vscode.workspace.openTextDocument(uri);
  ctx.sessions.bind(document);
  await vscode.window.showTextDocument(document);

  return uri;
}

export async function openMeta(ctx: CommandContext, doc: DocumentMeta, server: string) {
  const folderSegments =
    server === ctx.client().baseUrl ? ctx.tree.getFolderSegments(doc.folderId) : [];
  const uri = await openDocument(
    ctx,
    { server, documentId: doc.id },
    markdownFilename(doc.title),
    folderSegments,
  );
  if (server === ctx.client().baseUrl) ctx.recent.visit(doc);

  return uri;
}
