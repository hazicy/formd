import type * as vscode from 'vscode';
import type { CommandContext } from './context.js';
import { registerCommentCommands } from './comments.js';
import { registerDocumentCommands } from './documents.js';
import { registerEditorCommands } from './editor.js';
import { registerFolderCommands } from './folders.js';
import { registerWorkspaceCommands } from './settings.js';

export { createRegister, type CommandContext } from './context.js';

export function registerCommands(
  ctx: CommandContext,
  context: vscode.ExtensionContext,
) {
  registerCommentCommands(ctx);
  registerDocumentCommands(ctx);
  registerFolderCommands(ctx);
  registerEditorCommands(ctx);
  registerWorkspaceCommands(ctx, context);
}
