import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { createMiddleware } from "hono/factory";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  isCollaboratorRole,
  isDocumentId,
  isFolderId,
  MAX_CONTENT_LENGTH,
  MAX_TITLE_LENGTH,
  type User,
} from "@formd/shared";
import type { AuthService } from "./auth";
import { buildCommentInbox } from "./comments";
import type { DocumentService } from "./documents";
import { searchDocuments } from "./search";
import { HttpError, type AppStore } from "./storage/index";

interface AppVariables {
  jsonBody: Record<string, unknown>;
  user: User;
}

function parseBooleanQuery(value: string | undefined): boolean | undefined {
  if (value === undefined) return undefined;
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;

  return undefined;
}

export interface CollaborationAccessHooks {
  disconnectUser(documentId: string, userId: string): void;
  disconnectShareToken(documentId: string, shareToken: string): void;
}

export function createHttpApp(
  documents: DocumentService,
  store: AppStore,
  auth: AuthService,
  allowedOrigins: string[],
  collaboration?: CollaborationAccessHooks,
) {
  const app = new Hono<{ Variables: AppVariables }>();

  app.use(
    "/api/*",
    cors({
      origin: allowedOrigins,
      credentials: true,
      allowMethods: ["GET", "HEAD", "PUT", "PATCH", "POST", "DELETE"],
      allowHeaders: ["Content-Type", "Authorization"],
      exposeHeaders: ["set-auth-token"],
    }),
  );

  const limitJsonBody = bodyLimit({
    maxSize: 2 * 1024 * 1024,
    onError: (c) => c.json({ error: "请求正文过大" }, 413, { Connection: "close" }),
  });

  const parseJsonBody = createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
    let body: Record<string, unknown> = {};
    const contentType = c.req.header("content-type")?.split(";")[0].trim();

    if (contentType?.toLowerCase() === "application/json") {
      const raw = await c.req.text();

      if (raw) {
        try {
          const parsed: unknown = JSON.parse(raw);
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
            return c.json({ error: "请求正文必须是 JSON 对象" }, 400);
          body = parsed as Record<string, unknown>;
        } catch {
          return c.json({ error: "请求正文不是有效的 JSON" }, 400);
        }
      }
    }

    c.set("jsonBody", body);
    await next();
  });

  const requireAuth = createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
    const session = await auth.getSession(c.req.raw.headers);
    if (!session) return c.json({ error: "请先登录" }, 401);
    c.set("user", session.user);
    await next();
  });

  // Public routes
  app.get("/api/health", (c) => c.json({ ok: true }));

  app.get("/api/shared/:token", async (c) => {
    const token = c.req.param("token")?.trim();
    if (!token || token.length > 128) return c.json({ error: "分享链接无效或已过期" }, 404);
    const shared = await documents.getSharedDocument(token);
    if (!shared) return c.json({ error: "分享链接无效或已过期" }, 404);

    return c.json(shared);
  });

  // Better Auth routes (/api/auth/sign-up/email, /api/auth/sign-in/email, /api/auth/sign-out, /api/auth/get-session, /api/auth/update-user, etc.)
  app.on(["POST", "GET"], "/api/auth/*", (c) => auth.handler(c.req.raw));

  // Folders
  app.get("/api/folders", requireAuth, async (c) =>
    c.json(await store.listFolders(c.get("user").id)),
  );

  app.post("/api/folders", requireAuth, limitJsonBody, parseJsonBody, async (c) => {
    const { name, parentId = null } = c.get("jsonBody");

    if (
      typeof name !== "string" ||
      !name.trim() ||
      name.trim().length > MAX_TITLE_LENGTH ||
      (parentId !== null && !isFolderId(parentId))
    ) {
      return c.json({ error: "无效的文件夹名称或父目录" }, 400);
    }

    const now = new Date().toISOString();

    return c.json(
      await store.createFolder({
        id: randomUUID(),
        ownerId: c.get("user").id,
        name: name.trim(),
        parentId,
        createdAt: now,
        updatedAt: now,
      }),
      201,
    );
  });

  app.patch("/api/folders/:id", requireAuth, limitJsonBody, parseJsonBody, async (c) => {
    const id = c.req.param("id");
    const { name, parentId } = c.get("jsonBody");
    if (!isFolderId(id)) return c.json({ error: "文件夹不存在" }, 404);

    if (
      (name === undefined && parentId === undefined) ||
      (name !== undefined &&
        (typeof name !== "string" || !name.trim() || name.trim().length > MAX_TITLE_LENGTH)) ||
      (parentId !== undefined && parentId !== null && !isFolderId(parentId))
    ) {
      return c.json({ error: "无效的文件夹名称或父目录" }, 400);
    }

    return c.json(
      await store.updateFolder(id, c.get("user").id, {
        ...(name === undefined ? {} : { name: name.trim() }),
        ...(parentId === undefined ? {} : { parentId }),
      }),
    );
  });

  app.delete("/api/folders/:id", requireAuth, async (c) => {
    const id = c.req.param("id");
    if (!isFolderId(id)) return c.json({ error: "文件夹不存在" }, 404);
    const parentId = await documents.deleteFolder(id, c.get("user").id);

    return c.json({ ok: true, parentId });
  });

  // Personal / Agent API tokens
  app.get("/api/tokens", requireAuth, async (c) =>
    c.json(await store.listApiTokens(c.get("user").id)),
  );

  app.post("/api/tokens", requireAuth, limitJsonBody, parseJsonBody, async (c) => {
    const { name, expiresAt = null } = c.get("jsonBody");

    if (typeof name !== "string" || !name.trim() || name.trim().length > 80) {
      return c.json({ error: "Token 名称必须在 1 到 80 个字符之间" }, 400);
    }

    let normalizedExpiresAt: string | null = null;

    if (expiresAt !== null && expiresAt !== undefined) {
      if (typeof expiresAt !== "string") {
        return c.json({ error: "无效的过期时间" }, 400);
      }

      const parsed = new Date(expiresAt);

      if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
        return c.json({ error: "过期时间必须是未来的有效时间" }, 400);
      }

      normalizedExpiresAt = parsed.toISOString();
    }

    const token = `fmd_${randomBytes(32).toString("base64url")}`;
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const tokenPrefix = token.slice(0, 12);
    const meta = await store.createApiToken({
      id: randomUUID(),
      userId: c.get("user").id,
      name: name.trim(),
      tokenHash,
      tokenPrefix,
      expiresAt: normalizedExpiresAt,
      createdAt: new Date().toISOString(),
    });

    return c.json({ ...meta, token }, 201);
  });

  app.delete("/api/tokens/:id", requireAuth, async (c) => {
    const id = c.req.param("id");
    if (!isFolderId(id)) return c.json({ error: "Token 不存在" }, 404);
    const ok = await store.revokeApiToken(id, c.get("user").id);
    if (!ok) return c.json({ error: "Token 不存在" }, 404);

    return c.json({ ok: true });
  });

  // Search
  app.get("/api/search", requireAuth, async (c) => {
    const q = c.req.query("q")?.trim() ?? "";
    if (!q) return c.json([]);
    if (q.length > 200) return c.json({ error: "搜索关键词过长" }, 400);

    const pinned = parseBooleanQuery(c.req.query("pinned"));
    const favorited = parseBooleanQuery(c.req.query("favorited"));
    const rawScope = c.req.query("scope");
    let scope: "all" | "owned" | "shared" | undefined;

    if (rawScope !== undefined) {
      if (rawScope === "all" || rawScope === "owned" || rawScope === "shared") {
        scope = rawScope;
      } else {
        return c.json({ error: "无效的范围参数" }, 400);
      }
    }

    const rawFolderId = c.req.query("folderId");
    let folderId: string | null | undefined = undefined;

    if (rawFolderId !== undefined) {
      if (rawFolderId === "root" || rawFolderId === "") {
        folderId = null;
      } else if (isFolderId(rawFolderId)) {
        folderId = rawFolderId;
      } else {
        return c.json({ error: "无效的目录参数" }, 400);
      }
    }

    const rawLimit = c.req.query("limit");
    const limit = rawLimit !== undefined ? Number.parseInt(rawLimit, 10) : undefined;

    if (limit !== undefined && (!Number.isFinite(limit) || limit < 1)) {
      return c.json({ error: "无效的 limit 参数" }, 400);
    }

    return c.json(
      await searchDocuments(documents, c.get("user").id, q, {
        pinned,
        favorited,
        folderId,
        scope,
        limit,
      }),
    );
  });

  // Comment inbox
  app.get("/api/comment-inbox", requireAuth, async (c) => {
    const user = c.get("user");
    const entries = await documents.entriesForUser(user.id);

    return c.json(buildCommentInbox(user.name, entries));
  });

  // Documents
  app.get("/api/documents", requireAuth, async (c) => {
    const pinned = parseBooleanQuery(c.req.query("pinned"));
    const favorited = parseBooleanQuery(c.req.query("favorited"));
    const rawScope = c.req.query("scope");
    let scope: "all" | "owned" | "shared" | undefined;

    if (rawScope !== undefined) {
      if (rawScope === "all" || rawScope === "owned" || rawScope === "shared") {
        scope = rawScope;
      } else {
        return c.json({ error: "无效的范围参数" }, 400);
      }
    }

    const rawFolderId = c.req.query("folderId");
    let folderId: string | null | undefined = undefined;

    if (rawFolderId !== undefined) {
      if (rawFolderId === "root" || rawFolderId === "") {
        folderId = null;
      } else if (isFolderId(rawFolderId)) {
        folderId = rawFolderId;
      } else {
        return c.json({ error: "无效的目录参数" }, 400);
      }
    }

    return c.json(await documents.list(c.get("user").id, { pinned, favorited, folderId, scope }));
  });

  app.post("/api/documents", requireAuth, limitJsonBody, parseJsonBody, async (c) => {
    const { title = "未命名文档", content = "", folderId = null } = c.get("jsonBody");

    if (
      typeof title !== "string" ||
      typeof content !== "string" ||
      content.length > MAX_CONTENT_LENGTH ||
      (folderId !== null && !isFolderId(folderId))
    ) {
      return c.json({ error: "标题或正文格式错误，正文最多 100 万字符" }, 400);
    }

    return c.json(await documents.create(c.get("user").id, title, content, folderId), 201);
  });

  const requireDocument = createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
    const id = c.req.param("id");

    if (!id || !isDocumentId(id) || !documents.has(id)) {
      return c.json({ error: "文档不存在" }, 404);
    }

    await next();
  });

  app.use("/api/documents/:id", requireAuth, requireDocument);
  app.use("/api/documents/:id/*", requireAuth, requireDocument);

  app.patch("/api/documents/:id", limitJsonBody, parseJsonBody, async (c) => {
    const { title, folderId } = c.get("jsonBody");

    if (
      (title === undefined && folderId === undefined) ||
      (title !== undefined && typeof title !== "string") ||
      (folderId !== undefined && folderId !== null && !isFolderId(folderId))
    ) {
      return c.json({ error: "无效的标题或目录" }, 400);
    }

    const meta = await documents.update(c.req.param("id"), c.get("user").id, {
      ...(title === undefined ? {} : { title }),
      ...(folderId === undefined ? {} : { folderId }),
    });

    return meta ? c.json(meta) : c.json({ error: "文档不存在" }, 404);
  });

  app.patch("/api/documents/:id/state", limitJsonBody, parseJsonBody, async (c) => {
    const { pinned, favorited } = c.get("jsonBody");

    if (
      (pinned === undefined && favorited === undefined) ||
      (pinned !== undefined && typeof pinned !== "boolean") ||
      (favorited !== undefined && typeof favorited !== "boolean")
    ) {
      return c.json({ error: "请提供有效的 pinned 或 favorited 布尔值" }, 400);
    }

    const meta = await documents.setUserState(c.get("user").id, c.req.param("id"), {
      pinned,
      favorited,
    });

    return meta ? c.json(meta) : c.json({ error: "文档不存在" }, 404);
  });

  app.get("/api/documents/:id", async (c) => {
    const id = c.req.param("id");
    const role = await documents.resolveRole(id, c.get("user").id);
    if (!role) return c.json({ error: "无权访问此文档" }, 403);
    const ydoc = documents.getYDoc(id);
    if (!ydoc) return c.json({ error: "文档不存在" }, 404);

    return c.json({ content: ydoc.getText("content").toString(), role });
  });

  app.delete("/api/documents/:id", async (c) => {
    const deleted = await documents.remove(c.req.param("id"), c.get("user").id);

    return deleted ? c.json({ ok: true }) : c.json({ error: "文档不存在" }, 404);
  });

  // Document collaborators
  app.get("/api/documents/:id/members", async (c) => {
    return c.json(await documents.listMembers(c.req.param("id"), c.get("user").id));
  });

  app.post("/api/documents/:id/members", limitJsonBody, parseJsonBody, async (c) => {
    const { email, role } = c.get("jsonBody");

    if (typeof email !== "string" || !email.trim() || !isCollaboratorRole(role)) {
      return c.json({ error: "请提供有效的邮箱与协作者角色" }, 400);
    }

    const member = await documents.addMember(
      c.req.param("id"),
      c.get("user").id,
      email.trim(),
      role,
    );

    return c.json(member, 201);
  });

  app.patch("/api/documents/:id/members/:userId", limitJsonBody, parseJsonBody, async (c) => {
    const { role } = c.get("jsonBody");

    if (!isCollaboratorRole(role)) {
      return c.json({ error: "请提供有效的协作者角色" }, 400);
    }

    const documentId = c.req.param("id");
    const targetUserId = c.req.param("userId");
    const member = await documents.updateMemberRole(
      documentId,
      c.get("user").id,
      targetUserId,
      role,
    );
    collaboration?.disconnectUser(documentId, targetUserId);

    return c.json(member);
  });

  app.delete("/api/documents/:id/members/:userId", async (c) => {
    const documentId = c.req.param("id");
    const targetUserId = c.req.param("userId");
    const removed = await documents.removeMember(documentId, c.get("user").id, targetUserId);
    if (!removed) return c.json({ error: "协作者不存在" }, 404);
    collaboration?.disconnectUser(documentId, targetUserId);

    return c.json({ ok: true });
  });

  // Document share links
  app.get("/api/documents/:id/share-links", async (c) => {
    return c.json(await documents.listShareLinks(c.req.param("id"), c.get("user").id));
  });

  app.post("/api/documents/:id/share-links", limitJsonBody, parseJsonBody, async (c) => {
    const { expiresAt = null } = c.get("jsonBody");

    if (
      expiresAt !== null &&
      (typeof expiresAt !== "string" || Number.isNaN(Date.parse(expiresAt)))
    ) {
      return c.json({ error: "无效的过期时间" }, 400);
    }

    const link = await documents.createShareLink(c.req.param("id"), c.get("user").id, expiresAt);

    return c.json(link, 201);
  });

  app.delete("/api/documents/:id/share-links/:linkId", async (c) => {
    const documentId = c.req.param("id");
    const { revoked, token } = await documents.revokeShareLink(
      documentId,
      c.get("user").id,
      c.req.param("linkId"),
    );
    if (!revoked) return c.json({ error: "分享链接不存在" }, 404);
    if (token) collaboration?.disconnectShareToken(documentId, token);

    return c.json({ ok: true });
  });

  // Document versions
  app.get("/api/documents/:id/versions", async (c) => {
    return c.json(await documents.listVersions(c.req.param("id"), c.get("user").id));
  });

  app.post("/api/documents/:id/versions", limitJsonBody, parseJsonBody, async (c) => {
    const { label = null } = c.get("jsonBody");

    if (label !== null && (typeof label !== "string" || label.trim().length > MAX_TITLE_LENGTH)) {
      return c.json({ error: "无效的版本备注" }, 400);
    }

    const version = await documents.createVersion(
      c.req.param("id"),
      c.get("user").id,
      label ? label.trim() : null,
    );

    return c.json(version, 201);
  });

  app.get("/api/documents/:id/versions/:versionId", async (c) => {
    const version = await documents.getVersion(
      c.req.param("id"),
      c.req.param("versionId"),
      c.get("user").id,
    );

    return version ? c.json(version) : c.json({ error: "版本不存在" }, 404);
  });

  app.post("/api/documents/:id/versions/:versionId/restore", async (c) => {
    const restored = await documents.restoreVersion(
      c.req.param("id"),
      c.req.param("versionId"),
      c.get("user").id,
    );

    return restored ? c.json({ ok: true, ...restored }) : c.json({ error: "版本不存在" }, 404);
  });

  app.onError((error, c) => {
    if (error instanceof HttpError) return c.json({ error: error.message }, error.status);
    console.error(error);

    return c.json({ error: "服务器请求失败" }, 500);
  });

  return app;
}
