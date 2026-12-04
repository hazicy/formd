import type {
  AuthResponse,
  DocumentMeta,
  Folder,
  PresenceUser,
  User,
} from '@formd/shared';
import type { CommentInboxItem } from './comments';
import { DocumentSession } from './session';

export class ApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export interface FormdApiOptions {
  user?: PresenceUser;
  token?: string;
  onUnauthorized?: () => void;
}

export interface ListDocumentsParams {
  pinned?: boolean;
  favorited?: boolean;
  folderId?: string | null;
}

export class FormdApi {
  readonly baseUrl: string;
  user?: PresenceUser;
  token?: string;
  private onUnauthorized?: () => void;

  constructor(baseUrl: string, options: FormdApiOptions = {}) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.user = options.user;
    this.token = options.token;
    this.onUnauthorized = options.onUnauthorized;
  }

  setToken(token?: string) {
    this.token = token;
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
      ...(init?.headers as Record<string, string> | undefined),
    };
    const response = await fetch(this.baseUrl + path, {
      ...init,
      headers,
    });
    if (!response.ok) {
      if (response.status === 401) this.onUnauthorized?.();
      const error = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      throw new ApiError(
        error.error || `请求失败 (${response.status})`,
        response.status,
      );
    }
    return response.json() as Promise<T>;
  }

  readonly auth = {
    register: async (input: {
      username: string;
      password: string;
      displayName?: string;
      avatarColor?: string;
    }): Promise<AuthResponse> => {
      const res = await this.request<AuthResponse>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      this.token = res.token;
      return res;
    },

    login: async (input: {
      username: string;
      password: string;
    }): Promise<AuthResponse> => {
      const res = await this.request<AuthResponse>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      this.token = res.token;
      return res;
    },

    logout: async (): Promise<{ ok: boolean }> => {
      const res = await this.request<{ ok: boolean }>('/api/auth/logout', {
        method: 'POST',
      });
      this.token = undefined;
      return res;
    },

    me: (): Promise<{ user: User }> => this.request('/api/auth/me'),

    updateProfile: (changes: {
      displayName?: string;
      avatarColor?: string;
    }): Promise<{ user: User }> =>
      this.request('/api/auth/me', {
        method: 'PATCH',
        body: JSON.stringify(changes),
      }),
  };

  readonly documents = {
    list: (params?: ListDocumentsParams): Promise<DocumentMeta[]> => {
      const query = new URLSearchParams();
      if (params?.pinned !== undefined)
        query.set('pinned', String(params.pinned));
      if (params?.favorited !== undefined)
        query.set('favorited', String(params.favorited));
      if (params?.folderId !== undefined)
        query.set(
          'folderId',
          params.folderId === null ? 'root' : params.folderId,
        );
      const suffix = query.toString() ? `?${query}` : '';
      return this.request(`/api/documents${suffix}`);
    },

    readContent: (id: string): Promise<{ content: string }> =>
      this.request(`/api/documents/${encodeURIComponent(id)}`),

    create: (
      title = '未命名文档',
      content = '',
      folderId: string | null = null,
    ): Promise<DocumentMeta> =>
      this.request('/api/documents', {
        method: 'POST',
        body: JSON.stringify({ title, content, folderId }),
      }),

    rename: (id: string, title: string): Promise<DocumentMeta> =>
      this.request(`/api/documents/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ title }),
      }),

    move: (id: string, folderId: string | null): Promise<DocumentMeta> =>
      this.request(`/api/documents/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ folderId }),
      }),

    delete: (id: string): Promise<{ ok: boolean }> =>
      this.request(`/api/documents/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),

    setState: (
      id: string,
      changes: { pinned?: boolean; favorited?: boolean },
    ): Promise<DocumentMeta> =>
      this.request(`/api/documents/${encodeURIComponent(id)}/state`, {
        method: 'PATCH',
        body: JSON.stringify(changes),
      }),

    pin: (id: string, pinned = true): Promise<DocumentMeta> =>
      this.documents.setState(id, { pinned }),

    favorite: (id: string, favorited = true): Promise<DocumentMeta> =>
      this.documents.setState(id, { favorited }),

    commentInbox: (
      name?: string,
      signal?: AbortSignal,
    ): Promise<CommentInboxItem[]> => {
      const suffix = name ? `?${new URLSearchParams({ name })}` : '';
      return this.request(`/api/comment-inbox${suffix}`, { signal });
    },
  };

  readonly folders = {
    list: (): Promise<Folder[]> => this.request('/api/folders'),

    create: (name: string, parentId: string | null = null): Promise<Folder> =>
      this.request('/api/folders', {
        method: 'POST',
        body: JSON.stringify({ name, parentId }),
      }),

    update: (
      id: string,
      changes: Partial<Pick<Folder, 'name' | 'parentId'>>,
    ): Promise<Folder> =>
      this.request(`/api/folders/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(changes),
      }),

    delete: (id: string): Promise<{ ok: boolean; parentId?: string | null }> =>
      this.request(`/api/folders/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
  };

  connect(id: string, user = this.user): DocumentSession {
    return new DocumentSession(this.baseUrl, id, user, () => this.token);
  }
}
