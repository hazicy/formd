import * as vscode from 'vscode';
import { type Folder } from '@formd/shared';
import { pickDestination } from '../views/folder-picker.js';
import type { CommandContext } from './context.js';
import { choose, openMeta } from './helpers.js';

export function registerDocumentCommands(ctx: CommandContext) {
  const { register, client, tree } = ctx;
  register('formd.openDocument', async (doc) => {
    const target = client();
    const selected = await choose(ctx, doc, target);
    if (selected) return openMeta(ctx, selected, target.baseUrl);
  });
  const createDocument = async (folder?: Folder) => {
    const target = client();
    const title = await vscode.window.showInputBox({
      title: vscode.l10n.t('New Document'),
      prompt: folder?.id
        ? vscode.l10n.t('Create document in “{0}”', folder.name)
        : vscode.l10n.t('Create a document at the root'),
      value: vscode.l10n.t('Untitled document'),
    });
    if (title === undefined) return;
    const doc = await target.create(title, undefined, folder?.id);
    await tree.refresh();
    return openMeta(ctx, doc, target.baseUrl);
  };
  register('formd.createDocument', () => createDocument());
  register<Folder>('formd.createDocumentInFolder', async (folder) => {
    if (!folder || !('parentId' in folder)) return;
    return createDocument(folder);
  });
  register('formd.moveDocument', async (doc) => {
    const target = client();
    const selected = await choose(ctx, doc, target);
    if (!selected) return;
    const destination = await pickDestination(target, selected.folderId);
    if (!destination) return;
    await target.move(selected.id, destination.id);
    await tree.refresh();
  });
  register('formd.renameDocument', async (doc) => {
    const target = client();
    const selected = await choose(ctx, doc, target);
    if (!selected) return;
    const title = await vscode.window.showInputBox({
      title: vscode.l10n.t('Rename Document'),
      prompt: vscode.l10n.t('Document title'),
      value: selected.title,
    });
    if (title === undefined) return;
    await target.rename(selected.id, title);
    await tree.refresh();
  });
  register('formd.deleteDocument', async (doc) => {
    const target = client();
    const selected = await choose(ctx, doc, target);
    if (!selected) return;
    if (
      (await vscode.window.showWarningMessage(
        vscode.l10n.t('Permanently delete “{0}”?', selected.title),
        { modal: true },
        vscode.l10n.t('Delete'),
      )) === vscode.l10n.t('Delete')
    ) {
      await target.delete(selected.id);
      await tree.refresh();
    }
  });
  register('formd.openInBrowser', async (doc) => {
    const target = client();
    const selected = await choose(ctx, doc, target);
    if (!selected) return;
    const base = vscode.workspace
      .getConfiguration('formd')
      .get('webUrl', 'http://localhost:5173');
    const url = new URL(base);
    url.hash = selected.id;
    await vscode.env.openExternal(vscode.Uri.parse(url.toString()));
  });
  register('formd.refreshDocuments', () => tree.refresh());
}
