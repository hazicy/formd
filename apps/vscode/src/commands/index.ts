import type { CommandContext } from "./context";
import { registerAuthCommands } from "./auth";
import { registerCommentCommands } from "./comments";
import { registerDocumentCommands } from "./documents";
import { registerEditorCommands } from "./editor";
import { registerFolderCommands } from "./folders";
import { registerWorkspaceCommands } from "./settings";
import { registerShareCommands } from "./share";
import { registerVersionCommands } from "./versions";

export { createRegister, type CommandContext } from "./context";

export function registerCommands(ctx: CommandContext) {
  registerAuthCommands(ctx);
  registerCommentCommands(ctx);
  registerDocumentCommands(ctx);
  registerFolderCommands(ctx);
  registerEditorCommands(ctx);
  registerWorkspaceCommands(ctx);
  registerShareCommands(ctx);
  registerVersionCommands(ctx);
}
