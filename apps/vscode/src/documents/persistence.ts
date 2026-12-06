import * as vscode from "vscode";
import type { DocumentPersistence } from "@formd/client";

export function createVscodePersistence(baseUri: vscode.Uri): DocumentPersistence {
  const dirUri = vscode.Uri.joinPath(baseUri, "yjs-cache");
  let dirReady: Promise<void> | null = null;

  const ensureDir = () => {
    dirReady ??= Promise.resolve(vscode.workspace.fs.createDirectory(dirUri)).then(() => {});

    return dirReady;
  };

  const fileUri = (documentId: string) =>
    vscode.Uri.joinPath(dirUri, `${encodeURIComponent(documentId)}.bin`);

  return {
    async load(documentId) {
      try {
        return await vscode.workspace.fs.readFile(fileUri(documentId));
      } catch {
        return null;
      }
    },

    async save(documentId, state) {
      await ensureDir();
      await vscode.workspace.fs.writeFile(fileUri(documentId), state);
    },

    async delete(documentId) {
      try {
        await vscode.workspace.fs.delete(fileUri(documentId));
      } catch {
        /* file may not exist */
      }
    },
  };
}
