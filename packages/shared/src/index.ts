export * from "./presence";
export * from "./selection";
export * from "./comments";
export * from "./commentRanges";

export interface User {
  id: string;
  email: string;
  name: string;
  avatarColor?: string | null;
  image?: string | null;
  emailVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserDocumentState {
  isPinned: boolean;
  pinnedAt: string | null;
  isFavorited: boolean;
  favoritedAt: string | null;
}

export type DocumentRole = "owner" | "editor" | "viewer";
export type CollaboratorRole = "editor" | "viewer";

export function isDocumentRole(value: unknown): value is DocumentRole {
  return value === "owner" || value === "editor" || value === "viewer";
}

export function isCollaboratorRole(value: unknown): value is CollaboratorRole {
  return value === "editor" || value === "viewer";
}

export interface DocumentMeta extends UserDocumentState {
  id: string;
  ownerId: string;
  title: string;
  excerpt: string;
  folderId: string | null;
  createdAt: string;
  updatedAt: string;
  role?: DocumentRole;
}

export function extractDocumentExcerpt(content: string, maxLength = 260): string {
  const normalized = content
    .replace(/\r\n?/g, "\n")
    .replace(/!\[[^\]]*\]\(data:[^)]*\)/g, "")
    .trim();

  if (!normalized) return "";

  const lines = normalized.split("\n").slice(0, 8);
  const sliced = lines.join("\n");

  if (sliced.length <= maxLength) return sliced;

  return sliced.slice(0, maxLength).trimEnd();
}

export interface DocumentMember {
  documentId: string;
  userId: string;
  email: string;
  name: string;
  avatarColor?: string | null;
  role: DocumentRole;
  createdAt: string;
  updatedAt: string;
}

export type PublicShareAccess = "off" | "viewer" | "editor";

export interface PublicShareState {
  access: PublicShareAccess;
  token: string | null;
  updatedAt: string | null;
}

export interface SharedDocumentView {
  id: string;
  title: string;
  content: string;
  role: CollaboratorRole;
  updatedAt: string;
}

export type VersionSource = "auto" | "manual" | "restore";

export interface DocumentVersionMeta {
  id: string;
  documentId: string;
  versionNumber: number;
  title: string;
  source: VersionSource;
  label: string | null;
  createdBy: string | null;
  createdByName?: string | null;
  createdAt: string;
}

export interface DocumentVersionDetail extends DocumentVersionMeta {
  content: string;
}

export const MAX_TITLE_LENGTH = 160;
export const MAX_CONTENT_LENGTH = 1_000_000;
export const MAX_DISPLAY_NAME_LENGTH = 48;

export function normalizeTitle(value: string): string {
  return value.trim().slice(0, MAX_TITLE_LENGTH) || "未命名文档";
}

export function isDocumentId(value: string): boolean {
  return /^[a-zA-Z0-9_-]{1,80}$/.test(value);
}

export function markdownFilename(title: string): string {
  // oxlint-disable-next-line no-control-regex -- strip control chars from filenames
  return normalizeTitle(title).replace(/[\\/:*?"<>|\x00-\x1f]/g, "-") + ".md";
}

export interface ApiTokenMeta {
  id: string;
  name: string;
  tokenPrefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
}

export interface CreatedApiToken extends ApiTokenMeta {
  token: string;
}

export interface DocumentSearchMatch {
  line: number;
  text: string;
}

export interface DocumentSearchHit {
  document: DocumentMeta;
  titleMatch: boolean;
  score: number;
  matches: DocumentSearchMatch[];
}

export interface Folder {
  id: string;
  ownerId: string;
  parentId: string | null;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim();

  if (!trimmed) {
    throw new Error("请输入服务器地址");
  }

  if (!/^https?:\/\/[^/]+/i.test(trimmed) || /[\s?#@\\]/.test(trimmed)) {
    throw new Error("请输入完整的 HTTP 或 HTTPS 地址，不含账号、查询参数或片段。");
  }

  let parsed: URL;

  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("服务器地址无效，请检查域名和端口。");
  }

  if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || !parsed.hostname) {
    throw new Error("服务器地址必须以 http:// 或 https:// 开头");
  }

  return parsed.href.replace(/\/+$/, "");
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value);
}

export function isFolderId(value: unknown): value is string {
  return isUuid(value);
}

export type WorkspaceEventType = "documents" | "folders" | "inbox";

export interface WorkspaceEvent {
  type: WorkspaceEventType;
}
