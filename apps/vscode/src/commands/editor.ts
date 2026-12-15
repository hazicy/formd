import * as vscode from "vscode";
import type { CommandContext } from "./context";
import { openDocument } from "./helpers";

/** Commands acting on the active Formd editor or on local drafts. */
export function registerEditorCommands(ctx: CommandContext) {
  const { register, client, drafts, sessions } = ctx;
  register("formd.recoverDraft", async () => {
    const { baseUrl } = client();
    const available = drafts.list(baseUrl);

    if (!available.length) {
      void vscode.window.showInformationMessage(
        vscode.l10n.t("No local Formd drafts for this server."),
      );

      return;
    }

    const picked = await vscode.window.showQuickPick(
      available.map((draft) => ({
        label: `$(history) ${draft.filename}`,
        draft,
      })),
      {
        title: vscode.l10n.t("Recover Local Draft"),
        placeHolder: vscode.l10n.t("Choose a local Formd draft"),
      },
    );
    if (!picked) return;
    const action = await vscode.window.showQuickPick(
      [
        {
          label: `$(sync) ${vscode.l10n.t("Resume collaboration")}`,
          resume: true,
        },
        {
          label: `$(file-text) ${vscode.l10n.t("Open a local copy")}`,
          resume: false,
        },
      ],
      {
        title: picked.draft.filename,
        placeHolder: vscode.l10n.t("Choose an action"),
      },
    );
    if (!action) return;
    const { key, filename } = picked.draft;

    if (action.resume) {
      await openDocument(ctx, key, filename);

      return;
    }

    sessions.get(key)?.draft.flush();
    const content = drafts.read(key);
    if (content !== undefined)
      await vscode.window.showTextDocument(
        await vscode.workspace.openTextDocument({
          language: "markdown",
          content,
        }),
      );
  });
  register("formd.exportMarkdown", async () => {
    const document = vscode.window.activeTextEditor?.document;
    if (document?.uri.scheme !== "formd") return;
    const destination = await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.joinPath(
        vscode.workspace.workspaceFolders?.[0]?.uri ?? vscode.Uri.file(process.cwd()),
        document.uri.path.split("/").at(-1)!,
      ),
      filters: { Markdown: ["md"] },
    });
    if (destination)
      await vscode.workspace.fs.writeFile(
        destination,
        new TextEncoder().encode(document.getText()),
      );
  });
  register("formd.retrySync", async () => {
    const document = vscode.window.activeTextEditor?.document;
    if (document?.uri.scheme === "formd")
      sessions.getByUri(document.uri)?.session.retryPersistence();
  });
  register("formd.reconnect", async () => {
    const document = vscode.window.activeTextEditor?.document;
    if (document?.uri.scheme === "formd") sessions.getByUri(document.uri)?.session.reconnect();
  });
  for (const command of ["undo", "redo"] as const)
    register(`formd.${command}`, async () => {
      const document = vscode.window.activeTextEditor?.document;
      if (document?.uri.scheme === "formd")
        await sessions.getByUri(document.uri)?.binding?.[command]();
    });
}
