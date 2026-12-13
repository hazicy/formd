import * as vscode from "vscode";
import { type FormdApi } from "@formd/client";
import { type Folder } from "@formd/shared";
import { folderPath } from "../utils/format";

type DestinationOption = vscode.QuickPickItem & { id: string | null };

function buildDestinationOptions(
  folders: Folder[],
  current: string | null,
  movingFolder?: string,
): DestinationOption[] {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const options: DestinationOption[] = [];
  if (current !== null)
    options.push({
      label: `$(root-folder) ${vscode.l10n.t("Root")}`,
      id: null,
    });

  for (const folder of folders) {
    const path = folderPath(byId, folder.id);
    if (folder.id === current || path.some((part) => part.id === movingFolder)) continue;
    options.push({
      label: `$(folder) ${path.map((part) => part.name).join(" / ")}`,
      id: folder.id,
    });
  }

  return options;
}

export async function pickDestination(
  client: FormdApi,
  current: string | null,
  movingFolder?: string,
  cachedFolders?: Folder[],
): Promise<DestinationOption | undefined> {
  if (cachedFolders) {
    const options = buildDestinationOptions(cachedFolders, current, movingFolder);

    if (!options.length) {
      void vscode.window.showInformationMessage(
        vscode.l10n.t("Formd: No other destination folders are available."),
      );

      return undefined;
    }

    return vscode.window.showQuickPick(options, {
      title: vscode.l10n.t("Move to Folder"),
      placeHolder: vscode.l10n.t("Choose a destination folder"),
    });
  }

  const qp = vscode.window.createQuickPick<DestinationOption>();
  qp.title = vscode.l10n.t("Move to Folder");
  qp.placeholder = vscode.l10n.t("Loading folders…");
  qp.busy = true;

  let disposed = false;
  let fetchError: unknown;

  const picked = await new Promise<DestinationOption | undefined>((resolve) => {
    let settled = false;

    const finish = (value: DestinationOption | undefined) => {
      if (settled) return;
      settled = true;
      disposed = true;
      qp.dispose();
      resolve(value);
    };

    qp.onDidAccept(() => {
      const selected = qp.selectedItems[0];
      if (!selected) return;
      finish(selected);
    });
    qp.onDidHide(() => finish(undefined));
    qp.show();

    void client.folders
      .list()
      .then((folders) => {
        if (disposed) return;
        const options = buildDestinationOptions(folders, current, movingFolder);

        if (!options.length) {
          finish(undefined);
          void vscode.window.showInformationMessage(
            vscode.l10n.t("Formd: No other destination folders are available."),
          );

          return;
        }

        qp.items = options;
        qp.placeholder = vscode.l10n.t("Choose a destination folder");
        qp.busy = false;
      })
      .catch((error) => {
        if (disposed) return;
        fetchError = error;
        finish(undefined);
      });
  });

  if (fetchError) throw fetchError;

  return picked;
}
