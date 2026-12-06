import type { CommandContext } from "./context.js";
import { registerAuthCommands } from "./auth.js";
import { registerCommentCommands } from "./comments.js";
import { registerDocumentCommands } from "./documents.js";
import { registerEditorCommands } from "./editor.js";
import { registerFolderCommands } from "./folders.js";
import { registerWorkspaceCommands } from "./settings.js";

export { createRegister, type CommandContext } from "./context.js";

export function registerCommands(ctx: CommandContext) {
  registerAuthCommands(ctx);
  registerCommentCommands(ctx);
  registerDocumentCommands(ctx);
  registerFolderCommands(ctx);
  registerEditorCommands(ctx);
  registerWorkspaceCommands(ctx);
}
