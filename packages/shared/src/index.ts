export * from './presence';

export interface User {
  id: string;
  username: string;
  displayName: string;
  avatarColor: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface UserDocumentState {
  isPinned: boolean;
  pinnedAt: string | null;
  isFavorited: boolean;
  favoritedAt: string | null;
}

export interface DocumentMeta extends UserDocumentState {
  id: string;
  ownerId: string;
  title: string;
  folderId: string | null;
  createdAt: string;
  updatedAt: string;
}

export const MAX_TITLE_LENGTH = 160;
export const MAX_CONTENT_LENGTH = 1_000_000;
export const MAX_DISPLAY_NAME_LENGTH = 48;

export function normalizeTitle(value: string): string {
  return value.trim().slice(0, MAX_TITLE_LENGTH) || '未命名文档';
}

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidUsername(value: string): boolean {
  return /^[a-z0-9_.-]{2,32}$/.test(value);
}

export function isDocumentId(value: string): boolean {
  return /^[a-zA-Z0-9_-]{1,80}$/.test(value);
}

export function markdownFilename(title: string): string {
  return normalizeTitle(title).replace(/[\\/:*?"<>|\x00-\x1f]/g, '-') + '.md';
}

export interface Folder {
  id: string;
  ownerId: string;
  parentId: string | null;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export function isFolderId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value)
  );
}
