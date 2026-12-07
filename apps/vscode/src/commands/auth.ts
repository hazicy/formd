import * as vscode from "vscode";
import type { CommandContext } from "./context";

export function registerAuthCommands(ctx: CommandContext) {
  const { auth, register } = ctx;

  register("formd.signIn", async () => {
    const token = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: vscode.l10n.t("Formd: Waiting for browser sign-in…"),
        cancellable: true,
      },
      (_progress, token) => auth.signInWithBrowser(token),
    );

    if (token) {
      void vscode.window.showInformationMessage(vscode.l10n.t("Formd: Signed in"));
    }
  });

  register("formd.signOut", async () => {
    await auth.signOut();
    void vscode.window.showInformationMessage(vscode.l10n.t("Formd: Signed out"));
  });
}
