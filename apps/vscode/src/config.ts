import * as vscode from "vscode";
import { toPresenceUser, type PresenceUser, type User } from "@formd/shared";

export const DEFAULT_SERVER_URL = "http://localhost:3001";
export const DEFAULT_WEB_URL = "http://localhost:5173";

function formdConfig() {
  return vscode.workspace.getConfiguration("formd");
}

export function getServerUrl(): string {
  return formdConfig().get("serverUrl", DEFAULT_SERVER_URL);
}

export function getWebUrl(): string {
  return formdConfig().get("webUrl", DEFAULT_WEB_URL);
}

export async function updateServerUrl(server: string): Promise<void> {
  await formdConfig().update("serverUrl", server, vscode.ConfigurationTarget.Global);
}

export function createProfileResolver(
  getUser: () => User | undefined,
): () => PresenceUser | undefined {
  return () => {
    const user = getUser();
    if (!user) return undefined;
    const config = formdConfig();
    const displayName = config.get<string>("displayName")?.trim();
    const cursorColor = config.get<string>("cursorColor") || undefined;

    return toPresenceUser(user, "vscode", {
      name: displayName || undefined,
      color: cursorColor,
    });
  };
}
