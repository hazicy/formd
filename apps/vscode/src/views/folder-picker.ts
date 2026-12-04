import * as vscode from 'vscode';
import { type FormdApi } from '@formd/client';
import { folderPath } from '../utils/format.js';

export async function pickDestination(
  client: FormdApi,
  current: string | null,
  movingFolder?: string,
) {
  const folders = await client.folders.list();
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const options: { label: string; id: string | null }[] = [];
  if (current !== null)
    options.push({
      label: `$(root-folder) ${vscode.l10n.t('Root')}`,
      id: null,
    });
  for (const folder of folders) {
    const path = folderPath(byId, folder.id);
    if (folder.id === current || path.some((part) => part.id === movingFolder))
      continue;
    options.push({
      label: `$(folder) ${path.map((part) => part.name).join(' / ')}`,
      id: folder.id,
    });
  }
  if (!options.length) {
    void vscode.window.showInformationMessage(
      vscode.l10n.t('Formd: No other destination folders are available.'),
    );
    return undefined;
  }
  return vscode.window.showQuickPick(options, {
    title: vscode.l10n.t('Move to Folder'),
    placeHolder: vscode.l10n.t('Choose a destination folder'),
  });
}
