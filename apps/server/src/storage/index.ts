import type { BetterAuthOptions } from "better-auth";
import {
  MAX_TITLE_LENGTH,
  type ApiTokenMeta,
  type CollaboratorRole,
  type CommentMessage,
  type DocumentMeta,
  type DocumentMember,
  type DocumentVersionMeta,
  type Folder,
  type RelativeSelection,
  type User,
  type UserDocumentState,
  type VersionSource,
} from "@formd/shared";

export interface StoredPublicShare {
  documentId: string;
  token: string;
  role: CollaboratorRole;
  updatedAt: string;
}

export interface StoredDocumentVersion extends DocumentVersionMeta {
  state: Uint8Array;
}

export interface StoredDocumentMeta {
  id: string;
  ownerId: string;
  title: string;
  excerpt: string;
  folderId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoredDocument extends StoredDocumentMeta {
  contentText: string;
  state: Uint8Array;
}

export interface ListDocumentsFilter {
  pinned?: boolean;
  favorited?: boolean;
  folderId?: string | null;
  scope?: "all" | "owned" | "shared";
}

export interface StoredCommentThread {
  threadId: string;
  anchor: RelativeSelection | null;
  messages: CommentMessage[];
}

export interface StoredCommentThreadEntry {
  documentId: string;
  documentTitle: string;
  thread: StoredCommentThread;
}

export interface StoredUserDocumentState {
  userId: string;
  documentId: string;
  pinnedAt: string | null;
  favoritedAt: string | null;
  updatedAt: string;
}

export function toUserDocumentState(
  state?: Pick<StoredUserDocumentState, "pinnedAt" | "favoritedAt"> | null,
): UserDocumentState {
  const pinnedAt = state?.pinnedAt ?? null;
  const favoritedAt = state?.favoritedAt ?? null;

  return {
    isPinned: pinnedAt !== null,
    pinnedAt,
    isFavorited: favoritedAt !== null,
    favoritedAt,
  };
}

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: 403 | 404 | 409 = 409,
  ) {
    super(message);
  }
}

export function validateFolder(folders: Folder[], folder: Folder) {
  const byId = new Map(folders.map((entry) => [entry.id, entry]));
  let parentId = folder.parentId;

  while (parentId !== null) {
    if (parentId === folder.id) throw new HttpError("不能将文件夹移到自身或子文件夹中");
    const parent = byId.get(parentId);
    if (!parent || parent.ownerId !== folder.ownerId) throw new HttpError("父文件夹不存在", 404);
    parentId = parent.parentId;
  }

  if (
    folders.some(
      (entry) =>
        entry.id !== folder.id &&
        entry.ownerId === folder.ownerId &&
        entry.parentId === folder.parentId &&
        entry.name === folder.name,
    )
  )
    throw new HttpError("同级文件夹已存在同名文件夹");
}

export interface AppStore {
  readonly authDatabase: BetterAuthOptions["database"];

  // Documents
  loadDocuments(): Promise<StoredDocument[]>;
  getDocument(id: string): Promise<StoredDocument | null>;
  getDocumentMeta(id: string): Promise<StoredDocumentMeta | null>;
  listDocumentsForUser(userId: string, options?: ListDocumentsFilter): Promise<DocumentMeta[]>;
  searchDocumentsForUser(
    userId: string,
    terms: string[],
    options?: ListDocumentsFilter,
  ): Promise<Array<{ meta: DocumentMeta; contentText: string }>>;
  upsertDocument(doc: StoredDocument): Promise<void>;
  updateDocumentMeta(
    meta: Pick<StoredDocumentMeta, "id" | "title" | "folderId" | "updatedAt">,
  ): Promise<void>;
  deleteDocument(id: string): Promise<void>;

  // Unresolved comment threads index (for fast inbox queries)
  replaceUnresolvedCommentThreads(
    documentId: string,
    threads: StoredCommentThread[],
  ): Promise<void>;
  listUnresolvedCommentThreadsForUser(userId: string): Promise<StoredCommentThreadEntry[]>;

  // Per-user document states (pin / favorite)
  listUserDocumentStates(userId: string): Promise<Map<string, UserDocumentState>>;
  getUserDocumentState(userId: string, documentId: string): Promise<UserDocumentState>;
  setUserDocumentState(
    userId: string,
    documentId: string,
    changes: { pinned?: boolean; favorited?: boolean },
  ): Promise<UserDocumentState>;

  // Folders
  listFolders(ownerId: string): Promise<Folder[]>;
  createFolder(folder: Folder): Promise<Folder>;
  updateFolder(
    id: string,
    ownerId: string,
    changes: Partial<Pick<Folder, "parentId" | "name">>,
  ): Promise<Folder>;
  deleteFolder(id: string, ownerId: string): Promise<string | null>;

  // Users lookup (for collaborator management)
  findUserByEmail(
    email: string,
  ): Promise<Pick<User, "id" | "email" | "name" | "avatarColor"> | null>;
  findUserById(id: string): Promise<Pick<User, "id" | "email" | "name" | "avatarColor"> | null>;

  // Document collaborators
  listDocumentMembers(documentId: string): Promise<DocumentMember[]>;
  listUserMemberships(userId: string): Promise<Map<string, CollaboratorRole>>;
  getDocumentMemberRole(documentId: string, userId: string): Promise<CollaboratorRole | null>;
  upsertDocumentMember(member: {
    documentId: string;
    userId: string;
    role: CollaboratorRole;
    invitedBy: string | null;
  }): Promise<DocumentMember>;
  removeDocumentMember(documentId: string, userId: string): Promise<boolean>;

  // Document public share (1:1 per document)
  getPublicShare(documentId: string): Promise<StoredPublicShare | null>;
  upsertPublicShare(share: StoredPublicShare): Promise<StoredPublicShare>;
  deletePublicShare(documentId: string): Promise<StoredPublicShare | null>;
  findPublicShareByToken(token: string): Promise<StoredPublicShare | null>;

  // Document versions
  listDocumentVersions(documentId: string): Promise<DocumentVersionMeta[]>;
  getDocumentVersion(documentId: string, versionId: string): Promise<StoredDocumentVersion | null>;
  createDocumentVersion(version: {
    id: string;
    documentId: string;
    title: string;
    state: Uint8Array;
    source: VersionSource;
    label: string | null;
    createdBy: string | null;
    createdAt: string;
  }): Promise<DocumentVersionMeta>;
  pruneAutoVersions(documentId: string, keepCount: number): Promise<void>;

  // Personal / Agent API tokens
  listApiTokens(userId: string): Promise<ApiTokenMeta[]>;
  createApiToken(input: {
    id: string;
    userId: string;
    name: string;
    tokenHash: string;
    tokenPrefix: string;
    expiresAt: string | null;
    createdAt: string;
  }): Promise<ApiTokenMeta>;
  revokeApiToken(id: string, userId: string): Promise<boolean>;
  resolveApiToken(tokenHash: string): Promise<{ tokenId: string; user: User } | null>;

  close(): Promise<void>;
}

export function folderRemoval(folders: Folder[], id: string, ownerId: string) {
  const folder = folders.find((entry) => entry.id === id && entry.ownerId === ownerId);
  if (!folder) throw new HttpError("文件夹不存在", 404);
  const { parentId } = folder;
  const scoped = folders.filter((entry) => entry.ownerId === ownerId);
  const names = new Set(
    scoped.filter((entry) => entry.parentId === parentId).map((entry) => entry.name),
  );
  const children = scoped.filter((entry) => entry.parentId === id);
  const reserved = new Set([...names, ...children.map((child) => child.name)]);
  const moved = children.map((child) => {
    let { name } = child;

    if (names.has(name)) {
      let index = 2;

      do {
        const suffix = ` (${index++})`;
        name = child.name.slice(0, MAX_TITLE_LENGTH - suffix.length) + suffix;
      } while (reserved.has(name));

      reserved.add(name);
    }

    return { ...child, name, parentId, updatedAt: new Date().toISOString() };
  });

  return { parentId, moved };
}
