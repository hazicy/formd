import * as vscode from "vscode";
import { type Folder } from "@formd/shared";
import { getWebUrl } from "../config";
import { pickDestination } from "../views/folder-picker";
import type { CommandContext } from "./context";
import { choose, openMeta } from "./helpers";

export function registerDocumentCommands(ctx: CommandContext) {
  const { register, client, tree } = ctx;
  register("formd.openDocument", async (doc) => {
    const target = client();
    const selected = await choose(ctx, doc, target, { preferActive: false });
    if (selected) return openMeta(ctx, selected, target.baseUrl);
  });

  const createDocument = async (folder?: Folder) => {
    const target = client();
    const title = await vscode.window.showInputBox({
      title: vscode.l10n.t("New Document"),
      prompt: folder?.id
        ? vscode.l10n.t("Create document in “{0}”", folder.name)
        : vscode.l10n.t("Create a document at the root"),
      value: vscode.l10n.t("Untitled document"),
      validateInput: (value) =>
        value.trim() ? undefined : vscode.l10n.t("Enter a document title"),
    });
    if (title === undefined) return;
    const doc = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Window,
        title: vscode.l10n.t("Creating document…"),
      },
      () => target.documents.create(title.trim(), undefined, folder?.id),
    );
    await tree.refresh({ silent: true });

    return openMeta(ctx, doc, target.baseUrl);
  };

  register("formd.createDocument", () => createDocument());
  register<Folder>("formd.createDocumentInFolder", async (folder) => {
    if (!folder || !("parentId" in folder)) return;

    return createDocument(folder);
  });
  register("formd.moveDocument", async (doc) => {
    const target = client();
    const selected = await choose(ctx, doc, target);
    if (!selected) return;
    const destination = await pickDestination(
      target,
      selected.folderId,
      undefined,
      tree.getCached(target.baseUrl)?.folders,
    );
    if (!destination) return;
    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Window,
        title: vscode.l10n.t("Moving document…"),
      },
      () => target.documents.move(selected.id, destination.id),
    );
    await tree.refresh({ silent: true });
  });
  register("formd.renameDocument", async (doc) => {
    const target = client();
    const selected = await choose(ctx, doc, target);
    if (!selected) return;
    const title = await vscode.window.showInputBox({
      title: vscode.l10n.t("Rename Document"),
      prompt: vscode.l10n.t("Document title"),
      value: selected.title,
      validateInput: (value) =>
        value.trim() ? undefined : vscode.l10n.t("Enter a document title"),
    });
    if (title === undefined) return;
    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Window,
        title: vscode.l10n.t("Renaming document…"),
      },
      () => target.documents.rename(selected.id, title.trim()),
    );
    await tree.refresh({ silent: true });
  });
  register("formd.deleteDocument", async (doc) => {
    const target = client();
    const selected = await choose(ctx, doc, target);
    if (!selected) return;

    if (
      (await vscode.window.showWarningMessage(
        vscode.l10n.t("Permanently delete “{0}”?", selected.title),
        { modal: true },
        vscode.l10n.t("Delete"),
      )) === vscode.l10n.t("Delete")
    ) {
      await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Window,
          title: vscode.l10n.t("Deleting document…"),
        },
        () => target.documents.delete(selected.id),
      );
      await tree.refresh({ silent: true });
    }
  });

  const setPin = async (doc: Parameters<typeof choose>[1], pinned?: boolean) => {
    const target = client();
    const selected = await choose(ctx, doc, target);
    if (!selected) return;
    const nextPinned = pinned ?? !selected.isPinned;
    const rollback = tree.patchDocument(selected.id, { isPinned: nextPinned });

    try {
      await target.documents.pin(selected.id, nextPinned);
      void tree.refresh({ silent: true });
    } catch (error) {
      rollback?.();
      throw error;
    }
  };

  const setFavorite = async (doc: Parameters<typeof choose>[1], favorited?: boolean) => {
    const target = client();
    const selected = await choose(ctx, doc, target);
    if (!selected) return;
    const nextFavorited = favorited ?? !selected.isFavorited;
    const rollback = tree.patchDocument(selected.id, { isFavorited: nextFavorited });

    try {
      await target.documents.favorite(selected.id, nextFavorited);
      void tree.refresh({ silent: true });
    } catch (error) {
      rollback?.();
      throw error;
    }
  };

  register("formd.togglePin", (doc) => setPin(doc));
  register("formd.pinDocument", (doc) => setPin(doc, true));
  register("formd.unpinDocument", (doc) => setPin(doc, false));
  register("formd.toggleFavorite", (doc) => setFavorite(doc));
  register("formd.favoriteDocument", (doc) => setFavorite(doc, true));
  register("formd.unfavoriteDocument", (doc) => setFavorite(doc, false));
  register("formd.openInBrowser", async (doc) => {
    const target = client();
    const selected = await choose(ctx, doc, target);
    if (!selected) return;
    const url = new URL(getWebUrl());
    url.hash = selected.id;
    await vscode.env.openExternal(vscode.Uri.parse(url.toString()));
  });
  register("formd.searchDocuments", async () => {
    const target = client();

    type SearchItem = vscode.QuickPickItem & {
      hit: Awaited<ReturnType<typeof target.documents.search>>[number];
    };

    const qp = vscode.window.createQuickPick<SearchItem>();
    qp.title = vscode.l10n.t("Search Formd Documents");
    qp.placeholder = vscode.l10n.t("Type to search document titles and content…");
    qp.matchOnDescription = true;
    qp.matchOnDetail = true;

    let timer: ReturnType<typeof setTimeout> | undefined;
    let abort: AbortController | undefined;
    let disposed = false;

    const picked = await new Promise<SearchItem | undefined>((resolve) => {
      let settled = false;

      const finish = (value: SearchItem | undefined) => {
        if (settled) return;
        settled = true;
        disposed = true;
        if (timer) clearTimeout(timer);
        abort?.abort();
        qp.dispose();
        resolve(value);
      };

      qp.onDidChangeValue((value) => {
        if (timer) clearTimeout(timer);
        abort?.abort();
        const query = value.trim();

        if (!query) {
          qp.items = [];
          qp.busy = false;

          return;
        }

        qp.busy = true;
        timer = setTimeout(() => {
          const controller = new AbortController();
          abort = controller;
          void target.documents
            .search({ q: query, limit: 30 }, controller.signal)
            .then((hits) => {
              if (disposed || controller.signal.aborted) return;
              qp.items = hits.map((hit) => {
                const match = hit.matches[0];

                return {
                  label: `$(markdown) ${hit.document.title}`,
                  description: match
                    ? vscode.l10n.t("Line {0}", match.line)
                    : vscode.l10n.t("Title match"),
                  detail: match?.text.trim(),
                  alwaysShow: true,
                  hit,
                };
              });
              qp.busy = false;
            })
            .catch(() => {
              if (!disposed && !controller.signal.aborted) qp.busy = false;
            });
        }, 200);
      });

      qp.onDidAccept(() => {
        const selected = qp.selectedItems[0];
        if (!selected) return;
        finish(selected);
      });
      qp.onDidHide(() => finish(undefined));
      qp.show();
    });

    if (!picked) return;
    await openMeta(ctx, picked.hit.document, target.baseUrl);
    const match = picked.hit.matches[0];
    const editor = vscode.window.activeTextEditor;

    if (match && editor) {
      const line = Math.max(0, Math.min(match.line - 1, editor.document.lineCount - 1));
      const pos = new vscode.Position(line, 0);
      editor.selection = new vscode.Selection(pos, pos);
      editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
    }
  });
  register("formd.renameSelected", async (item) => {
    const selected = item ?? tree.view.selection[0];
    if (!selected) return;
    await vscode.commands.executeCommand(
      "parentId" in selected ? "formd.renameFolder" : "formd.renameDocument",
      selected,
    );
  });
  register("formd.deleteSelected", async (item) => {
    const selected = item ?? tree.view.selection[0];
    if (!selected) return;
    await vscode.commands.executeCommand(
      "parentId" in selected ? "formd.deleteFolder" : "formd.deleteDocument",
      selected,
    );
  });
  register("formd.refreshDocuments", () => tree.refresh());
}
