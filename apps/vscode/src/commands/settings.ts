import * as vscode from 'vscode';
import { type PresenceMember } from '@formd/shared';
import { getServerUrl, updateServerUrl } from '../config.js';
import type { CommandContext } from './context.js';

/** Server configuration, recent list and collaborator commands. */
export function registerWorkspaceCommands(ctx: CommandContext) {
  const { register, recent, presence } = ctx;
  register('formd.clearRecent', () => recent.clear());
  register('formd.configureServer', async () => {
    const server = await vscode.window.showInputBox({
      title: vscode.l10n.t('Configure Server'),
      prompt: vscode.l10n.t('Formd server URL'),
      value: getServerUrl(),
      validateInput: (value) => {
        try {
          const url = new URL(value);
          return ['http:', 'https:'].includes(url.protocol)
            ? undefined
            : vscode.l10n.t('Use an http:// or https:// URL');
        } catch {
          return vscode.l10n.t('Enter a valid server URL');
        }
      },
    });
    if (server === undefined) return;
    await updateServerUrl(server);
  });
  register('formd.showMembers', () => presence.showMembers());
  register<PresenceMember>('formd.jumpToMember', (member) => {
    if (member) presence.jumpToMember(member);
  });
  register<PresenceMember>('formd.followMember', (member) => {
    if (member) presence.jumpToMember(member, true);
  });
  register('formd.stopFollowing', () => presence.stopFollowing());
}
