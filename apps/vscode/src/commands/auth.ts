import * as vscode from "vscode";
import type { CommandContext } from "./context";

export function registerAuthCommands(ctx: CommandContext) {
  const { auth, register } = ctx;

  register("formd.signIn", async () => {
    const session = await vscode.authentication.getSession("formd", [], {
      createIfNone: true,
    });

    if (session) {
      void vscode.window.showInformationMessage(vscode.l10n.t("Formd: Signed in"));
    }
  });

  register("formd.signOut", async () => {
    await auth.signOut();
    void vscode.window.showInformationMessage(vscode.l10n.t("Formd: Signed out"));
  });
}
