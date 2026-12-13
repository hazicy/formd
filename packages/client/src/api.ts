import { createGuestUser } from "@formd/shared";
import type {
  ApiTokenMeta,
  CollaboratorRole,
  CommentInboxItem,
  CreatedApiToken,
  DocumentMember,
  DocumentMeta,
  DocumentSearchHit,
  DocumentVersionDetail,
  DocumentVersionMeta,
  Folder,
  PresenceUser,
  PublicShareAccess,
  PublicShareState,
  SharedDocumentView,
  WorkspaceEvent,
} from "@formd/shared";
import { subscribeWorkspaceEvents, type SubscribeEventsOptions } from "./events";
import type { DocumentPersistence } from "./persistence";
import { DocumentSession } from "./session";

export class ApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export interface FormdApiOptions {
  user?: PresenceUser;
  token?: string;
  getToken?: () => string | undefined;
  credentials?: RequestCredentials;
  onUnauthorized?: () => void;
  persistence?: DocumentPersistence;
}

export interface ListDocumentsParams {
  pinned?: boolean;
  favorited?: boolean;
  folderId?: string | null;
  scope?: "all" | "owned" | "shared";
}

export interface SearchDocumentsParams extends ListDocumentsParams {
  q: string;
  limit?: number;
}

export class FormdApi {
  readonly baseUrl: string;
  user?: PresenceUser;
  token?: string;
  private getTokenFn?: () => string | undefined;
  private credentials: RequestCredentials;
  private onUnauthorized?: () => void;
  private persistence?: DocumentPersistence;

  constructor(baseUrl: string, options: FormdApiOptions = {}) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.user = options.user;
    this.token = options.token;
    this.getTokenFn = options.getToken;
    this.credentials = options.credentials ?? "include";
    this.onUnauthorized = options.onUnauthorized;
    this.persistence = options.persistence;
  }

  private resolveToken(): string | undefined {
    return this.getTokenFn ? this.getTokenFn() : this.token;
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const token = this.resolveToken();
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers as Record<string, string> | undefined),
    };
    const response = await fetch(this.baseUrl + path, {
      ...init,
      credentials: this.credentials,
      headers,
    });

    if (!response.ok) {
      if (response.status === 401) this.onUnauthorized?.();
      const error = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      throw new ApiError(error.error || `请求失败 (${response.status})`, response.status);
    }

    return response.json() as Promise<T>;
  }

  readonly documents = {
    list: (params?: ListDocumentsParams): Promise<DocumentMeta[]> => {
      const query = new URLSearchParams();
      if (params?.pinned !== undefined) query.set("pinned", String(params.pinned));
      if (params?.favorited !== undefined) query.set("favorited", String(params.favorited));
      if (params?.folderId !== undefined)
        query.set("folderId", params.folderId === null ? "root" : params.folderId);
      if (params?.scope !== undefined) query.set("scope", params.scope);
      const suffix = query.toString() ? `?${query}` : "";

      return this.request(`/api/documents${suffix}`);
    },

    search: (params: SearchDocumentsParams, signal?: AbortSignal): Promise<DocumentSearchHit[]> => {
      const query = new URLSearchParams({ q: params.q });
      if (params.pinned !== undefined) query.set("pinned", String(params.pinned));
      if (params.favorited !== undefined) query.set("favorited", String(params.favorited));
      if (params.folderId !== undefined)
        query.set("folderId", params.folderId === null ? "root" : params.folderId);
      if (params.scope !== undefined) query.set("scope", params.scope);
      if (params.limit !== undefined) query.set("limit", String(params.limit));

      return this.request(`/api/search?${query}`, { signal });
    },

    readContent: (id: string): Promise<{ content: string }> =>
      this.request(`/api/documents/${encodeURIComponent(id)}`),

    create: (
      title = "未命名文档",
      content = "",
      folderId: string | null = null,
    ): Promise<DocumentMeta> =>
      this.request("/api/documents", {
        method: "POST",
        body: JSON.stringify({ title, content, folderId }),
      }),

    rename: (id: string, title: string): Promise<DocumentMeta> =>
      this.request(`/api/documents/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ title }),
      }),

    move: (id: string, folderId: string | null): Promise<DocumentMeta> =>
      this.request(`/api/documents/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ folderId }),
      }),

    delete: async (id: string): Promise<{ ok: boolean }> => {
      const result = await this.request<{ ok: boolean }>(
        `/api/documents/${encodeURIComponent(id)}`,
        {
          method: "DELETE",
        },
      );
      void this.persistence?.delete?.(id)?.catch(() => {});

      return result;
    },

    setState: (
      id: string,
      changes: { pinned?: boolean; favorited?: boolean },
    ): Promise<DocumentMeta> =>
      this.request(`/api/documents/${encodeURIComponent(id)}/state`, {
        method: "PATCH",
        body: JSON.stringify(changes),
      }),

    pin: (id: string, pinned = true): Promise<DocumentMeta> =>
      this.documents.setState(id, { pinned }),

    favorite: (id: string, favorited = true): Promise<DocumentMeta> =>
      this.documents.setState(id, { favorited }),

    commentInbox: (signal?: AbortSignal): Promise<CommentInboxItem[]> =>
      this.request("/api/comment-inbox", { signal }),
  };

  readonly folders = {
    list: (): Promise<Folder[]> => this.request("/api/folders"),

    create: (name: string, parentId: string | null = null): Promise<Folder> =>
      this.request("/api/folders", {
        method: "POST",
        body: JSON.stringify({ name, parentId }),
      }),

    update: (id: string, changes: Partial<Pick<Folder, "name" | "parentId">>): Promise<Folder> =>
      this.request(`/api/folders/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify(changes),
      }),

    delete: (id: string): Promise<{ ok: boolean; parentId?: string | null }> =>
      this.request(`/api/folders/${encodeURIComponent(id)}`, {
        method: "DELETE",
      }),
  };

  readonly members = {
    list: (documentId: string): Promise<DocumentMember[]> =>
      this.request(`/api/documents/${encodeURIComponent(documentId)}/members`),

    add: (documentId: string, email: string, role: CollaboratorRole): Promise<DocumentMember> =>
      this.request(`/api/documents/${encodeURIComponent(documentId)}/members`, {
        method: "POST",
        body: JSON.stringify({ email, role }),
      }),

    updateRole: (
      documentId: string,
      userId: string,
      role: CollaboratorRole,
    ): Promise<DocumentMember> =>
      this.request(
        `/api/documents/${encodeURIComponent(documentId)}/members/${encodeURIComponent(userId)}`,
        {
          method: "PATCH",
          body: JSON.stringify({ role }),
        },
      ),

    remove: (documentId: string, userId: string): Promise<{ ok: boolean }> =>
      this.request(
        `/api/documents/${encodeURIComponent(documentId)}/members/${encodeURIComponent(userId)}`,
        {
          method: "DELETE",
        },
      ),
  };

  readonly publicShare = {
    get: (documentId: string): Promise<PublicShareState> =>
      this.request(`/api/documents/${encodeURIComponent(documentId)}/public-share`),

    set: (documentId: string, access: PublicShareAccess): Promise<PublicShareState> =>
      this.request(`/api/documents/${encodeURIComponent(documentId)}/public-share`, {
        method: "PUT",
        body: JSON.stringify({ access }),
      }),

    reset: (documentId: string): Promise<PublicShareState> =>
      this.request(`/api/documents/${encodeURIComponent(documentId)}/public-share/reset`, {
        method: "POST",
      }),
  };

  readonly shared = {
    get: (token: string): Promise<SharedDocumentView> =>
      this.request(`/api/shared/${encodeURIComponent(token)}`),
  };

  readonly versions = {
    list: (documentId: string): Promise<DocumentVersionMeta[]> =>
      this.request(`/api/documents/${encodeURIComponent(documentId)}/versions`),

    create: (documentId: string, label?: string): Promise<DocumentVersionMeta> =>
      this.request(`/api/documents/${encodeURIComponent(documentId)}/versions`, {
        method: "POST",
        body: JSON.stringify(label ? { label } : {}),
      }),

    get: (documentId: string, versionId: string): Promise<DocumentVersionDetail> =>
      this.request(
        `/api/documents/${encodeURIComponent(documentId)}/versions/${encodeURIComponent(versionId)}`,
      ),

    restore: (
      documentId: string,
      versionId: string,
    ): Promise<{ ok: boolean; document: DocumentMeta; version: DocumentVersionMeta }> =>
      this.request(
        `/api/documents/${encodeURIComponent(documentId)}/versions/${encodeURIComponent(versionId)}/restore`,
        {
          method: "POST",
          body: JSON.stringify({}),
        },
      ),
  };

  readonly tokens = {
    list: (): Promise<ApiTokenMeta[]> => this.request("/api/tokens"),

    create: (name: string, expiresAt?: string | null): Promise<CreatedApiToken> =>
      this.request("/api/tokens", {
        method: "POST",
        body: JSON.stringify({ name, ...(expiresAt !== undefined ? { expiresAt } : {}) }),
      }),

    revoke: (id: string): Promise<{ ok: boolean }> =>
      this.request(`/api/tokens/${encodeURIComponent(id)}`, {
        method: "DELETE",
      }),
  };

  readonly events = {
    subscribe: (
      onEvent: (event: WorkspaceEvent) => void,
      options?: SubscribeEventsOptions,
    ): (() => void) =>
      subscribeWorkspaceEvents(
        {
          baseUrl: this.baseUrl,
          getToken: () => this.resolveToken(),
          credentials: this.credentials,
          onUnauthorized: this.onUnauthorized,
        },
        onEvent,
        options,
      ),
  };

  connect(id: string, user = this.user, options?: { shareToken?: string }): DocumentSession {
    const shareToken = options?.shareToken;

    if (!user && !shareToken) {
      throw new Error("FormdApi.connect requires an authenticated PresenceUser");
    }

    return new DocumentSession(
      this.baseUrl,
      id,
      user ?? createGuestUser("web"),
      () => this.resolveToken(),
      shareToken,
      shareToken ? undefined : this.persistence,
    );
  }
}
