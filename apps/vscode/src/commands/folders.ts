import * as vscode from "vscode";
import { type Folder } from "@formd/shared";
import { pickDestination } from "../views/folder-picker";
import type { CommandContext } from "./context";

export function registerFolderCommands(ctx: CommandContext) {
  const { register, client, tree } = ctx;

  const createFolder = async (folder?: Folder) => {
    const target = client();
    const name = await vscode.window.showInputBox({
      title: vscode.l10n.t("New Folder"),
      prompt: folder?.id
        ? vscode.l10n.t("Create folder in “{0}”", folder.name)
        : vscode.l10n.t("Create a folder at the root"),
      placeHolder: vscode.l10n.t("Folder name"),
      validateInput: (value) => (value.trim() ? undefined : vscode.l10n.t("Enter a folder name")),
    });
    if (!name?.trim()) return;
    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Window,
        title: vscode.l10n.t("Creating folder…"),
      },
      () => target.folders.create(name.trim(), folder?.id),
    );
    await tree.refresh({ silent: true });
  };

  register("formd.createFolder", () => createFolder());
  register<Folder>("formd.createFolderInFolder", async (folder) => {
    if (!folder || !("parentId" in folder)) return;

    return createFolder(folder);
  });
  register<Folder>("formd.renameFolder", async (folder) => {
    if (!folder?.id) return;
    const target = client();
    const name = (
      await vscode.window.showInputBox({
        title: vscode.l10n.t("Rename Folder"),
        prompt: vscode.l10n.t("Rename Formd folder"),
        value: folder.name,
        validateInput: (value) => (value.trim() ? undefined : vscode.l10n.t("Enter a folder name")),
      })
    )?.trim();
    if (!name || name === folder.name) return;
    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Window,
        title: vscode.l10n.t("Renaming folder…"),
      },
      () => target.folders.update(folder.id, { name }),
    );
    await tree.refresh({ silent: true });
  });
  register<Folder>("formd.moveFolder", async (folder) => {
    if (!folder?.id) return;
    const target = client();
    const destination = await pickDestination(
      target,
      folder.parentId,
      folder.id,
      tree.getCached(target.baseUrl)?.folders,
    );
    if (!destination) return;
    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Window,
        title: vscode.l10n.t("Moving folder…"),
      },
      () => target.folders.update(folder.id, { parentId: destination.id }),
    );
    await tree.refresh({ silent: true });
  });
  register<Folder>("formd.deleteFolder", async (folder) => {
    if (!folder?.id) return;
    const target = client();
    if (
      (await vscode.window.showWarningMessage(
        vscode.l10n.t(
          "Delete the folder “{0}”? Its contents will move up one level. Conflicting folder names will be numbered.",
          folder.name,
        ),
        { modal: true },
        vscode.l10n.t("Delete"),
      )) !== vscode.l10n.t("Delete")
    )
      return;
    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Window,
        title: vscode.l10n.t("Deleting folder…"),
      },
      () => target.folders.delete(folder.id),
    );
    await tree.refresh({ silent: true });
  });
}
