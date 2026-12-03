import * as vscode from 'vscode';
import { type PresenceMember } from '@formd/shared';
import type { CommandContext } from './context.js';

/** Server configuration, recent list and collaborator commands. */
export function registerWorkspaceCommands(
  ctx: CommandContext,
  context: vscode.ExtensionContext,
) {
  const { register, recent, presence } = ctx;
  register('formd.clearRecent', async () => recent.clear());
  register('formd.configureServer', async () => {
    const config = vscode.workspace.getConfiguration('formd');
    const server = await vscode.window.showInputBox({
      title: vscode.l10n.t('Configure Server'),
      prompt: vscode.l10n.t('Formd server URL'),
      value: config.get('serverUrl', 'http://localhost:3001'),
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
    await config.update('serverUrl', server, vscode.ConfigurationTarget.Global);
  });
  context.subscriptions.push(
    vscode.commands.registerCommand('formd.showMembers', () =>
      presence.showMembers(),
    ),
    vscode.commands.registerCommand(
      'formd.jumpToMember',
      (member: PresenceMember) => presence.jumpToMember(member),
    ),
    vscode.commands.registerCommand(
      'formd.followMember',
      (member: PresenceMember) => presence.jumpToMember(member, true),
    ),
    vscode.commands.registerCommand('formd.stopFollowing', () =>
      presence.stopFollowing(),
    ),
  );
}
