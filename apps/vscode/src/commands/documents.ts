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
  register("formd.shareDocument", async (doc) => {
    const target = client();
    const selected = await choose(ctx, doc, target);
    if (!selected) return;

    const base = getWebUrl().replace(/\/$/, "");
    let members: DocumentMember[] = [];
    let isOwner = true;
    let publicShare: { access: PublicShareAccess; token: string | null; updatedAt: string | null } =
      { access: "off", token: null, updatedAt: null };
    let loaded = false;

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

    const pickAccess = async (): Promise<PublicShareAccess | "back" | undefined> => {
      type AccessOption = vscode.QuickPickItem & { access: PublicShareAccess };

      const sub = vscode.window.createQuickPick<AccessOption>();
      sub.title = vscode.l10n.t("Link Access");
      sub.buttons = [vscode.QuickInputButtons.Back];
      sub.items = [
        {
          label: `$(lock) ${vscode.l10n.t("Members only")}`,
          access: "off",
        },
        {
          label: `$(globe) ${vscode.l10n.t("Anyone with link can read")}`,
          access: "viewer",
        },
        {
          label: `$(edit) ${vscode.l10n.t("Anyone with link can edit")}`,
          access: "editor",
        },
      ];

      return new Promise((resolve) => {
        let settled = false;

        const finish = (value: PublicShareAccess | "back" | undefined) => {
          if (settled) return;
          settled = true;
          sub.dispose();
          resolve(value);
        };

        sub.onDidAccept(() => finish(sub.selectedItems[0]?.access));
        sub.onDidTriggerButton((btn) => {
          if (btn === vscode.QuickInputButtons.Back) finish("back");
        });
        sub.onDidHide(() => finish(undefined));
        sub.show();
      });
    };

    const promptInvite = async (): Promise<
      { email: string; role: CollaboratorRole } | "back" | undefined
    > => {
      const input = vscode.window.createInputBox();
      input.title = vscode.l10n.t("Invite Collaborator");
      input.prompt = vscode.l10n.t("Enter the registered email address");
      input.buttons = [vscode.QuickInputButtons.Back];

      const email = await new Promise<string | "back" | undefined>((resolve) => {
        let settled = false;

        const finish = (value: string | "back" | undefined) => {
          if (settled) return;
          settled = true;
          input.dispose();
          resolve(value);
        };

        input.onDidChangeValue((v) => {
          input.validationMessage =
            !v.trim() || v.trim().includes("@")
              ? undefined
              : vscode.l10n.t("Enter a valid email address");
        });
        input.onDidAccept(() => {
          const trimmed = input.value.trim();

          if (!trimmed.includes("@")) {
            input.validationMessage = vscode.l10n.t("Enter a valid email address");

            return;
          }

          finish(trimmed);
        });
        input.onDidTriggerButton((btn) => {
          if (btn === vscode.QuickInputButtons.Back) finish("back");
        });
        input.onDidHide(() => finish(undefined));
        input.show();
      });

      if (!email) return undefined;
      if (email === "back") return "back";

      type RoleOption = vscode.QuickPickItem & { role: CollaboratorRole };

      const roleQp = vscode.window.createQuickPick<RoleOption>();
      roleQp.title = vscode.l10n.t("Select collaborator role");
      roleQp.buttons = [vscode.QuickInputButtons.Back];
      roleQp.items = [
        { label: vscode.l10n.t("Editor"), role: "editor" },
        { label: vscode.l10n.t("Viewer"), role: "viewer" },
      ];

      const role = await new Promise<CollaboratorRole | "back" | undefined>((resolve) => {
        let settled = false;

        const finish = (value: CollaboratorRole | "back" | undefined) => {
          if (settled) return;
          settled = true;
          roleQp.dispose();
          resolve(value);
        };

        roleQp.onDidAccept(() => finish(roleQp.selectedItems[0]?.role));
        roleQp.onDidTriggerButton((btn) => {
          if (btn === vscode.QuickInputButtons.Back) finish("back");
        });
        roleQp.onDidHide(() => finish(undefined));
        roleQp.show();
      });

      if (!role || role === "back") return role;

      return { email, role };
    };

    const showShareMenu = async (): Promise<void> => {
      const qp = vscode.window.createQuickPick<ShareItem>();
      qp.title = vscode.l10n.t("Share “{0}”", selected.title);
      qp.placeholder = loaded
        ? vscode.l10n.t("Manage public access and collaborators")
        : vscode.l10n.t("Loading share settings…");

      if (loaded) {
        qp.items = buildItems();
      } else {
        qp.busy = true;
      }

      let disposed = false;
      let nextStep: "access" | "invite" | undefined;
      let fetchError: unknown;

      await new Promise<void>((resolve) => {
        let settled = false;

        const finish = () => {
          if (settled) return;
          settled = true;
          disposed = true;
          qp.dispose();
          resolve();
        };

        qp.onDidAccept(async () => {
          const picked = qp.selectedItems[0];
          if (!picked) return;

          if (picked.action === "copy") {
            finish();
            await vscode.env.clipboard.writeText(currentShareUrl());
            void vscode.window.showInformationMessage(vscode.l10n.t("Link copied to clipboard."));
          } else if (picked.action === "access") {
            nextStep = "access";
            finish();
          } else if (picked.action === "invite") {
            nextStep = "invite";
            finish();
          }
        });

        qp.onDidTriggerItemButton(async ({ item, button }) => {
          if (item.action === "access" && button === resetBtn) {
            qp.busy = true;

            try {
              publicShare = await target.publicShare.reset(selected.id);
              if (!disposed) qp.items = buildItems();
              await vscode.env.clipboard.writeText(currentShareUrl());
              void vscode.window.showInformationMessage(
                vscode.l10n.t("Public link reset and copied. Previous link is invalid."),
              );
            } finally {
              if (!disposed) qp.busy = false;
            }
          } else if (item.action === "member" && item.member) {
            const member = item.member;

            if (button === switchRoleBtn) {
              const nextRole: CollaboratorRole = member.role === "editor" ? "viewer" : "editor";
              qp.busy = true;

              try {
                const updated = await target.members.updateRole(
                  selected.id,
                  member.userId,
                  nextRole,
                );
                members = members.map((m) => (m.userId === member.userId ? updated : m));
                if (!disposed) qp.items = buildItems();
              } finally {
                if (!disposed) qp.busy = false;
              }
            } else if (button === removeMemberBtn) {
              qp.busy = true;

              try {
                await target.members.remove(selected.id, member.userId);
                members = members.filter((m) => m.userId !== member.userId);
                if (!disposed) qp.items = buildItems();
                void vscode.window.showInformationMessage(
                  vscode.l10n.t("Removed collaborator: {0}", member.name),
                );
              } finally {
                if (!disposed) qp.busy = false;
              }
            }
          }
        });

        qp.onDidHide(finish);
        qp.show();

        if (!loaded) {
          void Promise.all([
            target.members.list(selected.id),
            target.publicShare.get(selected.id).catch(() => {
              isOwner = false;

              return { access: "off" as const, token: null, updatedAt: null };
            }),
          ])
            .then(([loadedMembers, loadedShare]) => {
              members = loadedMembers;
              publicShare = loadedShare;
              loaded = true;
              if (disposed) return;
              qp.items = buildItems();
              qp.placeholder = vscode.l10n.t("Manage public access and collaborators");
              qp.busy = false;
            })
            .catch((error) => {
              if (disposed) return;
              fetchError = error;
              finish();
            });
        }
      });

      if (fetchError) throw fetchError;

      if (nextStep === "access") {
        const chosen = await pickAccess();
        if (!chosen) return;

        if (chosen !== "back") {
          publicShare = await vscode.window.withProgress(
            {
              location: vscode.ProgressLocation.Window,
              title: vscode.l10n.t("Updating link access…"),
            },
            () => target.publicShare.set(selected.id, chosen),
          );
          void vscode.window.showInformationMessage(
            vscode.l10n.t("Link access updated: {0}", accessLabel(publicShare.access)),
          );
        }

        return showShareMenu();
      }

      if (nextStep === "invite") {
        const result = await promptInvite();
        if (!result) return;

        if (result !== "back") {
          const added = await vscode.window.withProgress(
            {
              location: vscode.ProgressLocation.Window,
              title: vscode.l10n.t("Inviting collaborator…"),
            },
            () => target.members.add(selected.id, result.email, result.role),
          );
          members = [...members.filter((m) => m.userId !== added.userId), added];
          void vscode.window.showInformationMessage(
            vscode.l10n.t("Collaborator added: {0}", result.email),
          );
        }

        return showShareMenu();
      }
    };

    await showShareMenu();
  });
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
  register("formd.renameSelected", async () => {
    const selected = tree.view.selection[0];
    if (!selected) return;
    await vscode.commands.executeCommand(
      "parentId" in selected ? "formd.renameFolder" : "formd.renameDocument",
      selected,
    );
  });
  register("formd.deleteSelected", async () => {
    const selected = tree.view.selection[0];
    if (!selected) return;
    await vscode.commands.executeCommand(
      "parentId" in selected ? "formd.deleteFolder" : "formd.deleteDocument",
      selected,
    );
  });
  register("formd.refreshDocuments", () => tree.refresh());
}
