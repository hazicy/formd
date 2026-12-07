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
    const selected = await choose(ctx, doc, target);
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
    const doc = await target.documents.create(title.trim(), undefined, folder?.id);
    await tree.refresh();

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
    const destination = await pickDestination(target, selected.folderId);
    if (!destination) return;
    await target.documents.move(selected.id, destination.id);
    await tree.refresh();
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
    await target.documents.rename(selected.id, title.trim());
    await tree.refresh();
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
      await target.documents.delete(selected.id);
      await tree.refresh();
    }
  });

  const setPin = async (doc: Parameters<typeof choose>[1], pinned?: boolean) => {
    const target = client();
    const selected = await choose(ctx, doc, target);
    if (!selected) return;
    await target.documents.pin(selected.id, pinned ?? !selected.isPinned);
    await tree.refresh();
  };

  const setFavorite = async (doc: Parameters<typeof choose>[1], favorited?: boolean) => {
    const target = client();
    const selected = await choose(ctx, doc, target);
    if (!selected) return;
    await target.documents.favorite(selected.id, favorited ?? !selected.isFavorited);
    await tree.refresh();
  };

  register("formd.togglePin", (doc) => setPin(doc));
  register("formd.pinDocument", (doc) => setPin(doc, true));
  register("formd.unpinDocument", (doc) => setPin(doc, false));
  register("formd.toggleFavorite", (doc) => setFavorite(doc));
  register("formd.favoriteDocument", (doc) => setFavorite(doc, true));
  register("formd.unfavoriteDocument", (doc) => setFavorite(doc, false));
  register("formd.shareDocument", async (doc) => {
    const target = client();
    const selected = await choose(ctx, doc, target);
    if (!selected) return;
    let links = await target.shareLinks.list(selected.id);
    const base = getWebUrl().replace(/\/$/, "");

    type ShareItem = vscode.QuickPickItem & {
      action: "create" | "link";
      id?: string;
      url?: string;
    };

    const copyBtn: vscode.QuickInputButton = {
      iconPath: new vscode.ThemeIcon("copy"),
      tooltip: vscode.l10n.t("Copy Share Link"),
    };
    const revokeBtn: vscode.QuickInputButton = {
      iconPath: new vscode.ThemeIcon("trash"),
      tooltip: vscode.l10n.t("Revoke Share Link"),
    };

    const buildItems = (): ShareItem[] => [
      {
        label: `$(add) ${vscode.l10n.t("Create Read-Only Share Link")}`,
        action: "create",
      },
      ...links.map<ShareItem>((link) => {
        const url = `${base}/shared/${link.token}`;

        return {
          label: `$(link) ${url}`,
          description: link.token.slice(0, 12),
          action: "link",
          id: link.id,
          url,
          buttons: [copyBtn, revokeBtn],
        };
      }),
    ];

    const qp = vscode.window.createQuickPick<ShareItem>();
    qp.title = vscode.l10n.t("Share “{0}”", selected.title);
    qp.placeholder = vscode.l10n.t("Select a link to copy, or create a new read-only share link");
    qp.items = buildItems();

    await new Promise<void>((resolve) => {
      qp.onDidAccept(async () => {
        const picked = qp.selectedItems[0];
        if (!picked) return;
        qp.hide();

        if (picked.action === "create") {
          const created = await target.shareLinks.create(selected.id);
          const url = `${base}/shared/${created.token}`;
          await vscode.env.clipboard.writeText(url);
          void vscode.window.showInformationMessage(
            vscode.l10n.t("Share link copied to clipboard."),
          );
        } else if (picked.url) {
          await vscode.env.clipboard.writeText(picked.url);
          void vscode.window.showInformationMessage(
            vscode.l10n.t("Share link copied to clipboard."),
          );
        }
      });

      qp.onDidTriggerItemButton(async ({ item, button }) => {
        if (button === copyBtn && item.url) {
          qp.hide();
          await vscode.env.clipboard.writeText(item.url);
          void vscode.window.showInformationMessage(
            vscode.l10n.t("Share link copied to clipboard."),
          );
        } else if (button === revokeBtn && item.id) {
          qp.busy = true;

          try {
            await target.shareLinks.revoke(selected.id, item.id);
            links = links.filter((link) => link.id !== item.id);
            qp.items = buildItems();
            void vscode.window.showInformationMessage(vscode.l10n.t("Share link revoked."));
          } finally {
            qp.busy = false;
          }
        }
      });

      qp.onDidHide(() => {
        qp.dispose();
        resolve();
      });
      qp.show();
    });
  });
  register("formd.openInBrowser", async (doc) => {
    const target = client();
    const selected = await choose(ctx, doc, target);
    if (!selected) return;
    const url = new URL(getWebUrl());
    url.hash = selected.id;
    await vscode.env.openExternal(vscode.Uri.parse(url.toString()));
  });
  register("formd.refreshDocuments", () => tree.refresh());
}
