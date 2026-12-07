import * as vscode from "vscode";
import {
  type CollaboratorRole,
  type DocumentMember,
  type Folder,
  type PublicShareAccess,
} from "@formd/shared";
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

    const base = getWebUrl().replace(/\/$/, "");
    let members = await target.members.list(selected.id);
    let isOwner = true;
    let publicShare = await target.publicShare.get(selected.id).catch(() => {
      isOwner = false;

      return { access: "off" as const, token: null, updatedAt: null };
    });

    type ShareItem = vscode.QuickPickItem & {
      action?: "copy" | "access" | "invite" | "member";
      member?: DocumentMember;
    };

    const resetBtn: vscode.QuickInputButton = {
      iconPath: new vscode.ThemeIcon("refresh"),
      tooltip: vscode.l10n.t("Reset Link"),
    };
    const switchRoleBtn: vscode.QuickInputButton = {
      iconPath: new vscode.ThemeIcon("arrow-swap"),
      tooltip: vscode.l10n.t("Switch Role (Editor / Viewer)"),
    };
    const removeMemberBtn: vscode.QuickInputButton = {
      iconPath: new vscode.ThemeIcon("trash"),
      tooltip: vscode.l10n.t("Remove Collaborator"),
    };

    const currentShareUrl = () =>
      publicShare.access !== "off" && publicShare.token
        ? `${base}/?share=${encodeURIComponent(publicShare.token)}`
        : `${base}/#${selected.id}`;

    const accessLabel = (access: PublicShareAccess) =>
      access === "editor"
        ? vscode.l10n.t("Anyone with link can edit")
        : access === "viewer"
          ? vscode.l10n.t("Anyone with link can read")
          : vscode.l10n.t("Members only");

    const buildItems = (): ShareItem[] => {
      const isPublic = publicShare.access !== "off" && Boolean(publicShare.token);
      const items: ShareItem[] = [
        {
          label: `$(copy) ${vscode.l10n.t("Copy Link")}`,
          description: accessLabel(publicShare.access),
          action: "copy",
        },
      ];

      if (isOwner) {
        items.push({
          label: `${isPublic ? "$(globe)" : "$(lock)"} ${vscode.l10n.t("Link Access")}: ${accessLabel(publicShare.access)}`,
          description: vscode.l10n.t("Select to change"),
          action: "access",
          buttons: isPublic ? [resetBtn] : undefined,
        });

        items.push({
          label: `$(person-add) ${vscode.l10n.t("Invite Collaborator…")}`,
          action: "invite",
        });
      }

      if (members.length) {
        items.push({
          label: vscode.l10n.t("Document Members"),
          kind: vscode.QuickPickItemKind.Separator,
        });

        for (const member of members) {
          const roleLabel =
            member.role === "owner"
              ? vscode.l10n.t("Owner")
              : member.role === "editor"
                ? vscode.l10n.t("Editor")
                : vscode.l10n.t("Viewer");
          items.push({
            label: `$(account) ${member.name}`,
            description: roleLabel,
            detail: member.email,
            action: "member",
            member,
            buttons:
              isOwner && member.role !== "owner" ? [switchRoleBtn, removeMemberBtn] : undefined,
          });
        }
      }

      return items;
    };

    const qp = vscode.window.createQuickPick<ShareItem>();
    qp.title = vscode.l10n.t("Share “{0}”", selected.title);
    qp.placeholder = vscode.l10n.t("Manage public access and collaborators");
    qp.items = buildItems();

    await new Promise<void>((resolve) => {
      qp.onDidAccept(async () => {
        const picked = qp.selectedItems[0];
        if (!picked) return;

        if (picked.action === "copy") {
          qp.hide();
          await vscode.env.clipboard.writeText(currentShareUrl());
          void vscode.window.showInformationMessage(vscode.l10n.t("Link copied to clipboard."));
        } else if (picked.action === "access") {
          qp.hide();
          const accessPick = await vscode.window.showQuickPick(
            [
              {
                label: `$(lock) ${vscode.l10n.t("Members only")}`,
                access: "off" as PublicShareAccess,
              },
              {
                label: `$(globe) ${vscode.l10n.t("Anyone with link can read")}`,
                access: "viewer" as PublicShareAccess,
              },
              {
                label: `$(edit) ${vscode.l10n.t("Anyone with link can edit")}`,
                access: "editor" as PublicShareAccess,
              },
            ],
            { title: vscode.l10n.t("Link Access") },
          );
          if (!accessPick) return;
          publicShare = await target.publicShare.set(selected.id, accessPick.access);
          void vscode.window.showInformationMessage(
            vscode.l10n.t("Link access updated: {0}", accessLabel(publicShare.access)),
          );
        } else if (picked.action === "invite") {
          qp.hide();
          const email = await vscode.window.showInputBox({
            title: vscode.l10n.t("Invite Collaborator"),
            prompt: vscode.l10n.t("Enter the registered email address"),
            validateInput: (v) =>
              v.trim().includes("@") ? undefined : vscode.l10n.t("Enter a valid email address"),
          });
          if (!email) return;
          const rolePick = await vscode.window.showQuickPick(
            [
              { label: vscode.l10n.t("Editor"), role: "editor" as CollaboratorRole },
              { label: vscode.l10n.t("Viewer"), role: "viewer" as CollaboratorRole },
            ],
            { title: vscode.l10n.t("Select collaborator role") },
          );
          if (!rolePick) return;
          await target.members.add(selected.id, email.trim(), rolePick.role);
          void vscode.window.showInformationMessage(
            vscode.l10n.t("Collaborator added: {0}", email.trim()),
          );
        }
      });

      qp.onDidTriggerItemButton(async ({ item, button }) => {
        if (item.action === "access" && button === resetBtn) {
          qp.busy = true;

          try {
            publicShare = await target.publicShare.reset(selected.id);
            qp.items = buildItems();
            await vscode.env.clipboard.writeText(currentShareUrl());
            void vscode.window.showInformationMessage(
              vscode.l10n.t("Public link reset and copied. Previous link is invalid."),
            );
          } finally {
            qp.busy = false;
          }
        } else if (item.action === "member" && item.member) {
          const member = item.member;

          if (button === switchRoleBtn) {
            const nextRole: CollaboratorRole = member.role === "editor" ? "viewer" : "editor";
            qp.busy = true;

            try {
              const updated = await target.members.updateRole(selected.id, member.userId, nextRole);
              members = members.map((m) => (m.userId === member.userId ? updated : m));
              qp.items = buildItems();
            } finally {
              qp.busy = false;
            }
          } else if (button === removeMemberBtn) {
            qp.busy = true;

            try {
              await target.members.remove(selected.id, member.userId);
              members = members.filter((m) => m.userId !== member.userId);
              qp.items = buildItems();
              void vscode.window.showInformationMessage(
                vscode.l10n.t("Removed collaborator: {0}", member.name),
              );
            } finally {
              qp.busy = false;
            }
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
