import * as vscode from "vscode";
import { resolveSelection } from "@formd/shared";
import { markdownFilename } from "@formd/shared";
import type { CommandContext } from "./context";
import { openDocument } from "./helpers";

export function registerCommentCommands(ctx: CommandContext) {
  const { register, comments, sessions } = ctx;
  register<vscode.CommentReply>("formd.submitComment", async (reply) => {
    if (reply) await comments.submit(reply);
  });
  register<vscode.Comment>("formd.deleteComment", async (comment) => {
    if (!comment) return;
    const confirm = vscode.l10n.t("Delete");

    if (
      (await vscode.window.showWarningMessage(
        vscode.l10n.t("Delete this comment?"),
        { modal: true },
        confirm,
      )) === confirm
    ) {
      comments.delete(comment);
    }
  });
  register<vscode.Comment>("formd.editComment", async (comment) => {
    if (comment) comments.edit(comment, "start");
  });
  register<vscode.Comment>("formd.saveComment", async (comment) => {
    if (comment) comments.edit(comment, "save");
  });
  register<vscode.Comment>("formd.cancelCommentEdit", async (comment) => {
    if (comment) comments.edit(comment, "cancel");
  });
  register<vscode.CommentThread>("formd.resolveComment", async (thread) => {
    if (thread) comments.resolve(thread, true);
  });
  register<vscode.CommentThread>("formd.reopenComment", async (thread) => {
    if (thread) comments.resolve(thread, false);
  });
  register("formd.commentInbox", async () => {
    const profile = ctx.getProfile();

    if (!profile) {
      void vscode.commands.executeCommand("formd.signIn");

      return;
    }

    const target = ctx.client();
    const items = await target.documents.commentInbox();

    if (!items.length) {
      void vscode.window.showInformationMessage(vscode.l10n.t("No Formd mentions or replies."));

      return;
    }

    const picked = await vscode.window.showQuickPick(
      items.map((item) => ({
        label: `${item.reason === "mention" ? "$(mention)" : "$(comment-discussion)"} ${item.documentTitle}`,
        description:
          item.reason === "mention"
            ? vscode.l10n.t("Mention from {0}", item.message.author)
            : vscode.l10n.t("Reply from {0}", item.message.author),
        detail: item.message.body.replace(/\s+/g, " ").slice(0, 160),
        item,
      })),
      {
        title: vscode.l10n.t("Formd Comment Inbox"),
        placeHolder: vscode.l10n.t("Select a comment to jump to"),
        matchOnDescription: true,
        matchOnDetail: true,
      },
    );
    if (!picked) return;
    const { documentId, documentTitle, anchor } = picked.item;
    const uri = await openDocument(
      ctx,
      { server: target.baseUrl, documentId },
      markdownFilename(documentTitle),
    );
    const binding = sessions.getByUri(uri)?.binding;
    if (!binding) return;
    await binding.flush();
    const editor = vscode.window.activeTextEditor;
    if (editor?.document.uri.toString() !== uri.toString()) return;
    const location = resolveSelection(binding.viewText, anchor);
    if (!location) return;
    editor.selection = new vscode.Selection(
      editor.document.positionAt(location.anchor),
      editor.document.positionAt(location.head),
    );
    editor.revealRange(editor.selection, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  });
}
