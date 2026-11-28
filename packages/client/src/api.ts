import type { DocumentMeta, Folder, PresenceUser } from '@formd/shared';
import type { CommentInboxItem } from './comments';
import { DocumentSession } from './session';

export class FormdApi {
  readonly baseUrl: string;
  user?: PresenceUser;
  constructor(baseUrl: string, user?: PresenceUser) {
    this.user = user;
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }
  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetch(this.baseUrl + path, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
    });
    if (!response.ok) {
      const error = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      throw new Error(error.error || `请求失败 (${response.status})`);
    }
    return response.json() as Promise<T>;
  }
  list(): Promise<DocumentMeta[]> {
    return this.request('/api/documents');
  }
  readContent(id: string): Promise<{ content: string }> {
    return this.request(`/api/documents/${encodeURIComponent(id)}`);
  }
  commentInbox(
    name: string,
    signal?: AbortSignal,
  ): Promise<CommentInboxItem[]> {
    return this.request(`/api/comment-inbox?${new URLSearchParams({ name })}`, {
      signal,
    });
  }
  create(
    title = '未命名文档',
    content = '',
    folderId: string | null = null,
  ): Promise<DocumentMeta> {
    return this.request('/api/documents', {
      method: 'POST',
      body: JSON.stringify({ title, content, folderId }),
    });
  }
  rename(id: string, title: string): Promise<DocumentMeta> {
    return this.request(`/api/documents/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    });
  }
  delete(id: string): Promise<{ ok: boolean }> {
    return this.request(`/api/documents/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  }
  move(id: string, folderId: string | null): Promise<DocumentMeta> {
    return this.request(`/api/documents/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ folderId }),
    });
  }
  listFolders(): Promise<Folder[]> {
    return this.request('/api/folders');
  }
  createFolder(name: string, parentId: string | null = null): Promise<Folder> {
    return this.request('/api/folders', {
      method: 'POST',
      body: JSON.stringify({ name, parentId }),
    });
  }
  updateFolder(
    id: string,
    changes: Partial<Pick<Folder, 'name' | 'parentId'>>,
  ): Promise<Folder> {
    return this.request(`/api/folders/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(changes),
    });
  }
  deleteFolder(id: string): Promise<{ ok: boolean; parentId?: string | null }> {
    return this.request(`/api/folders/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  }
  connect(id: string, user = this.user): DocumentSession {
    return new DocumentSession(this.baseUrl, id, user);
  }
}
