import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { createMiddleware } from 'hono/factory';
import { randomUUID } from 'node:crypto';
import {
  isDocumentId,
  isFolderId,
  MAX_CONTENT_LENGTH,
  MAX_TITLE_LENGTH,
  type User,
} from '@formd/shared';
import { AuthError, type AuthService } from './auth.js';
import { buildCommentInbox } from './comments.js';
import type { DocumentService } from './documents.js';
import { StorageConflict, type AppStore } from './storage/index.js';

interface AppVariables {
  jsonBody: Record<string, unknown>;
  user: User;
  sessionId: string;
}

function parseBearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

function parseBooleanQuery(value: string | undefined): boolean | undefined {
  if (value === undefined) return undefined;
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  return undefined;
}

export function createHttpApp(
  documents: DocumentService,
  store: AppStore,
  auth: AuthService,
  allowedOrigins: string[],
) {
  const app = new Hono<{ Variables: AppVariables }>();

  app.use(
    '/api/*',
    cors({
      origin: allowedOrigins,
      allowMethods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE'],
      allowHeaders: ['Content-Type', 'Authorization'],
    }),
  );

  const limitJsonBody = bodyLimit({
    maxSize: 2 * 1024 * 1024,
    onError: (c) =>
      c.json({ error: '请求正文过大' }, 413, { Connection: 'close' }),
  });

  const parseJsonBody = createMiddleware<{ Variables: AppVariables }>(
    async (c, next) => {
      let body: Record<string, unknown> = {};
      const contentType = c.req.header('content-type')?.split(';')[0].trim();
      if (contentType?.toLowerCase() === 'application/json') {
        const raw = await c.req.text();
        if (raw) {
          try {
            const parsed: unknown = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
              return c.json({ error: '请求正文必须是 JSON 对象' }, 400);
            body = parsed as Record<string, unknown>;
          } catch {
            return c.json({ error: '请求正文不是有效的 JSON' }, 400);
          }
        }
      }
      c.set('jsonBody', body);
      await next();
    },
  );

  const requireAuth = createMiddleware<{ Variables: AppVariables }>(
    async (c, next) => {
      const token = parseBearerToken(c.req.header('authorization'));
      if (!token) return c.json({ error: '请先登录' }, 401);
      const session = await auth.authenticate(token);
      if (!session) return c.json({ error: '登录已失效，请重新登录' }, 401);
      c.set('user', session.user);
      c.set('sessionId', session.sessionId);
      await next();
    },
  );

  // Public routes
  app.get('/api/health', (c) => c.json({ ok: true }));

  app.post('/api/auth/register', limitJsonBody, parseJsonBody, async (c) => {
    const { username, password, displayName, avatarColor } = c.get('jsonBody');
    if (typeof username !== 'string' || typeof password !== 'string') {
      return c.json({ error: '请提供用户名和密码' }, 400);
    }
    if (
      (displayName !== undefined && typeof displayName !== 'string') ||
      (avatarColor !== undefined && typeof avatarColor !== 'string')
    ) {
      return c.json({ error: '用户信息格式错误' }, 400);
    }
    const result = await auth.register({
      username,
      password,
      displayName,
      avatarColor,
    });
    return c.json(result, 201);
  });

  app.post('/api/auth/login', limitJsonBody, parseJsonBody, async (c) => {
    const { username, password } = c.get('jsonBody');
    if (typeof username !== 'string' || typeof password !== 'string') {
      return c.json({ error: '请提供用户名和密码' }, 400);
    }
    return c.json(await auth.login({ username, password }));
  });

  // Authenticated routes
  app.get('/api/auth/me', requireAuth, (c) => c.json({ user: c.get('user') }));

  app.patch(
    '/api/auth/me',
    requireAuth,
    limitJsonBody,
    parseJsonBody,
    async (c) => {
      const { displayName, avatarColor } = c.get('jsonBody');
      if (
        (displayName !== undefined && typeof displayName !== 'string') ||
        (avatarColor !== undefined && typeof avatarColor !== 'string')
      ) {
        return c.json({ error: '用户信息格式错误' }, 400);
      }
      const user = await auth.updateProfile(c.get('user').id, {
        displayName,
        avatarColor,
      });
      return c.json({ user });
    },
  );

  app.post('/api/auth/logout', requireAuth, async (c) => {
    await auth.logout(c.get('sessionId'));
    return c.json({ ok: true });
  });

  // Folders
  app.get('/api/folders', requireAuth, async (c) =>
    c.json(await store.listFolders(c.get('user').id)),
  );

  app.post(
    '/api/folders',
    requireAuth,
    limitJsonBody,
    parseJsonBody,
    async (c) => {
      const { name, parentId = null } = c.get('jsonBody');
      if (
        typeof name !== 'string' ||
        !name.trim() ||
        name.trim().length > MAX_TITLE_LENGTH ||
        (parentId !== null && !isFolderId(parentId))
      ) {
        return c.json({ error: '无效的文件夹名称或父目录' }, 400);
      }
      const now = new Date().toISOString();
      return c.json(
        await store.createFolder({
          id: randomUUID(),
          ownerId: c.get('user').id,
          name: name.trim(),
          parentId,
          createdAt: now,
          updatedAt: now,
        }),
        201,
      );
    },
  );

  app.patch(
    '/api/folders/:id',
    requireAuth,
    limitJsonBody,
    parseJsonBody,
    async (c) => {
      const id = c.req.param('id');
      const { name, parentId } = c.get('jsonBody');
      if (!isFolderId(id)) return c.json({ error: '文件夹不存在' }, 404);
      if (
        (name === undefined && parentId === undefined) ||
        (name !== undefined &&
          (typeof name !== 'string' ||
            !name.trim() ||
            name.trim().length > MAX_TITLE_LENGTH)) ||
        (parentId !== undefined && parentId !== null && !isFolderId(parentId))
      ) {
        return c.json({ error: '无效的文件夹名称或父目录' }, 400);
      }
      return c.json(
        await store.updateFolder(id, c.get('user').id, {
          ...(name === undefined ? {} : { name: name.trim() }),
          ...(parentId === undefined ? {} : { parentId }),
        }),
      );
    },
  );

  app.delete('/api/folders/:id', requireAuth, async (c) => {
    const id = c.req.param('id');
    if (!isFolderId(id)) return c.json({ error: '文件夹不存在' }, 404);
    const parentId = await documents.deleteFolder(id, c.get('user').id);
    return c.json({ ok: true, parentId });
  });

  // Comment inbox
  app.get('/api/comment-inbox', requireAuth, (c) => {
    const name = c.req.query('name')?.trim() || c.get('user').displayName;
    if (!name || name.length > 48)
      return c.json({ error: '显示名称无效' }, 400);
    return c.json(buildCommentInbox(name, documents.entries()));
  });

  // Documents
  app.get('/api/documents', requireAuth, async (c) => {
    const pinned = parseBooleanQuery(c.req.query('pinned'));
    const favorited = parseBooleanQuery(c.req.query('favorited'));
    const rawFolderId = c.req.query('folderId');
    let folderId: string | null | undefined = undefined;
    if (rawFolderId !== undefined) {
      if (rawFolderId === 'root' || rawFolderId === '') {
        folderId = null;
      } else if (isFolderId(rawFolderId)) {
        folderId = rawFolderId;
      } else {
        return c.json({ error: '无效的目录参数' }, 400);
      }
    }
    return c.json(
      await documents.list(c.get('user').id, { pinned, favorited, folderId }),
    );
  });

  app.post(
    '/api/documents',
    requireAuth,
    limitJsonBody,
    parseJsonBody,
    async (c) => {
      const {
        title = '未命名文档',
        content = '',
        folderId = null,
      } = c.get('jsonBody');
      if (
        typeof title !== 'string' ||
        typeof content !== 'string' ||
        content.length > MAX_CONTENT_LENGTH ||
        (folderId !== null && !isFolderId(folderId))
      ) {
        return c.json({ error: '标题或正文格式错误，正文最多 100 万字符' }, 400);
      }
      return c.json(
        await documents.create(c.get('user').id, title, content, folderId),
        201,
      );
    },
  );

  app.use('/api/documents/:id', requireAuth, async (c, next) => {
    const id = c.req.param('id');
    if (!id || !isDocumentId(id) || !documents.has(id)) {
      return c.json({ error: '文档不存在' }, 404);
    }
    await next();
  });

  app.use('/api/documents/:id/*', requireAuth, async (c, next) => {
    const id = c.req.param('id');
    if (!id || !isDocumentId(id) || !documents.has(id)) {
      return c.json({ error: '文档不存在' }, 404);
    }
    await next();
  });

  app.patch(
    '/api/documents/:id',
    limitJsonBody,
    parseJsonBody,
    async (c) => {
      const { title, folderId } = c.get('jsonBody');
      if (
        (title === undefined && folderId === undefined) ||
        (title !== undefined && typeof title !== 'string') ||
        (folderId !== undefined && folderId !== null && !isFolderId(folderId))
      ) {
        return c.json({ error: '无效的标题或目录' }, 400);
      }
      const meta = await documents.update(c.req.param('id'), c.get('user').id, {
        ...(title === undefined ? {} : { title }),
        ...(folderId === undefined ? {} : { folderId }),
      });
      return meta ? c.json(meta) : c.json({ error: '文档不存在' }, 404);
    },
  );

  app.patch(
    '/api/documents/:id/state',
    limitJsonBody,
    parseJsonBody,
    async (c) => {
      const { pinned, favorited } = c.get('jsonBody');
      if (
        (pinned === undefined && favorited === undefined) ||
        (pinned !== undefined && typeof pinned !== 'boolean') ||
        (favorited !== undefined && typeof favorited !== 'boolean')
      ) {
        return c.json({ error: '请提供有效的 pinned 或 favorited 布尔值' }, 400);
      }
      const meta = await documents.setUserState(
        c.get('user').id,
        c.req.param('id'),
        { pinned, favorited },
      );
      return meta ? c.json(meta) : c.json({ error: '文档不存在' }, 404);
    },
  );

  app.get('/api/documents/:id', (c) => {
    const ydoc = documents.getYDoc(c.req.param('id'));
    if (!ydoc) return c.json({ error: '文档不存在' }, 404);
    return c.json({ content: ydoc.getText('content').toString() });
  });

  app.delete('/api/documents/:id', async (c) => {
    const deleted = await documents.remove(c.req.param('id'), c.get('user').id);
    return deleted
      ? c.json({ ok: true })
      : c.json({ error: '文档不存在' }, 404);
  });

  app.onError((error, c) => {
    if (error instanceof AuthError)
      return c.json({ error: error.message }, error.status);
    if (error instanceof StorageConflict)
      return c.json({ error: error.message }, error.status);
    console.error(error);
    return c.json({ error: '服务器请求失败' }, 500);
  });

  return app;
}
