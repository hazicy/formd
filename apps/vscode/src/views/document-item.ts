import * as vscode from "vscode";
import { type DocumentMeta } from "@formd/shared";
import { formatRelativeTime } from "../utils/format";

export function documentContextValue(doc: Pick<DocumentMeta, "isPinned" | "isFavorited">): string {
  const parts = ["formdDocument"];
  if (doc.isPinned) parts.push("pinned");
  if (doc.isFavorited) parts.push("favorited");

  return parts.join(":");
}

export function documentIcon(
  doc: Pick<DocumentMeta, "isPinned" | "isFavorited">,
): vscode.ThemeIcon {
  if (doc.isPinned) return new vscode.ThemeIcon("pinned", new vscode.ThemeColor("charts.blue"));
  if (doc.isFavorited)
    return new vscode.ThemeIcon("star-full", new vscode.ThemeColor("charts.yellow"));

  return new vscode.ThemeIcon("markdown");
}

export function createDocumentTreeItem(
  doc: DocumentMeta,
  options?: {
    timestamp?: number;
    timeLabel?: string;
    timeIcon?: string;
    folderName?: string;
  },
): vscode.TreeItem {
  const item = new vscode.TreeItem(doc.title, vscode.TreeItemCollapsibleState.None);
  item.id = doc.id;
  item.contextValue = documentContextValue(doc);
  item.iconPath = documentIcon(doc);

  const time = formatRelativeTime(options?.timestamp ?? doc.updatedAt);
  const descParts: string[] = [];
  if (doc.isPinned && doc.isFavorited) descParts.push("★");
  if (options?.folderName) descParts.push(options.folderName);
  descParts.push(time);
  item.description = descParts.join(" · ");

  const tooltip = new vscode.MarkdownString(undefined, true);
  tooltip.appendMarkdown(`$(markdown) **${doc.title}**`);

  const badges: string[] = [];
  if (doc.isPinned) badges.push(`$(pinned) ${vscode.l10n.t("Pinned")}`);
  if (doc.isFavorited) badges.push(`$(star-full) ${vscode.l10n.t("Favorited")}`);
  if (badges.length) tooltip.appendMarkdown(`\n\n${badges.join("  ·  ")}`);

  const timeIcon = options?.timeIcon ?? "clock";
  const timeText =
    options?.timeLabel ??
    vscode.l10n.t("Updated {0}", new Date(doc.updatedAt).toLocaleString(vscode.env.language));
  tooltip.appendMarkdown(`\n\n$(${timeIcon}) ${timeText}`);
  tooltip.appendMarkdown(`\n\n\`${doc.id}\``);
  item.tooltip = tooltip;

  item.command = {
    command: "formd.openDocument",
    title: vscode.l10n.t("Open Document"),
    arguments: [doc],
  };

  return item;
}
