import * as vscode from "vscode";
import type { CommandContext } from "./context.js";

export function registerAuthCommands(ctx: CommandContext) {
  const { auth, register } = ctx;

  register("formd.signIn", async () => {
    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: vscode.l10n.t("Formd: Waiting for browser sign-in…"),
      },
      () => auth.signInWithBrowser(),
    );
    void vscode.window.showInformationMessage(vscode.l10n.t("Formd: Signed in"));
  });

  register("formd.signOut", async () => {
    await auth.signOut();
    void vscode.window.showInformationMessage(vscode.l10n.t("Formd: Signed out"));
  });
}
