import * as vscode from 'vscode';
import {
  createGuestUser,
  validPresenceUser,
  type PresenceUser,
} from '@formd/shared';

export const DEFAULT_SERVER_URL = 'http://localhost:3001';
export const DEFAULT_WEB_URL = 'http://localhost:5173';

function formdConfig() {
  return vscode.workspace.getConfiguration('formd');
}

export function getServerUrl(): string {
  return formdConfig().get('serverUrl', DEFAULT_SERVER_URL);
}

export function getWebUrl(): string {
  return formdConfig().get('webUrl', DEFAULT_WEB_URL);
}

export async function updateServerUrl(server: string): Promise<void> {
  await formdConfig().update(
    'serverUrl',
    server,
    vscode.ConfigurationTarget.Global,
  );
}

export function createProfileResolver(
  state: vscode.Memento,
): () => PresenceUser {
  const stored = state.get<PresenceUser>('formd.profile');
  const baseProfile = validPresenceUser(stored)
    ? stored
    : createGuestUser('vscode');
  void state.update('formd.profile', baseProfile);

  return () => {
    const config = formdConfig();
    const displayName = config.get<string>('displayName')?.trim().slice(0, 48);
    const cursorColor = config.get<string>('cursorColor') || '';
    return {
      ...baseProfile,
      name: displayName || baseProfile.name,
      color: /^#[0-9a-fA-F]{6}$/.test(cursorColor)
        ? cursorColor
        : baseProfile.color,
      client: 'vscode',
    };
  };
}
