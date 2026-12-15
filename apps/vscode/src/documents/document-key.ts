import { isDocumentId } from "@formd/shared";
import * as vscode from "vscode";

export interface DocumentKey {
  server: string;
  documentId: string;
}

export function documentKeyString({ server, documentId }: DocumentKey) {
  return JSON.stringify([server, documentId]);
}

export function documentUri(key: DocumentKey, filename: string, folderSegments: string[] = []) {
  const segments = [...folderSegments.map((s) => s.replace(/\//g, "-")), filename];

  return vscode.Uri.from({
    scheme: "formd",
    authority: Buffer.from(key.server).toString("hex"),
    path: `/${segments.join("/")}`,
    query: `id=${encodeURIComponent(key.documentId)}`,
  });
}

export function keyFromUri(uri: vscode.Uri): DocumentKey | undefined {
  const documentId = new URLSearchParams(uri.query).get("id") ?? "";
  const server = Buffer.from(uri.authority, "hex").toString();

  if (
    uri.scheme !== "formd" ||
    !isDocumentId(documentId) ||
    Buffer.from(server).toString("hex") !== uri.authority ||
    !/^https?:\/\//.test(server)
  ) {
    return undefined;
  }

  return { server, documentId };
}
