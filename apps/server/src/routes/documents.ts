import { isDocumentId, isFolderId, MAX_CONTENT_LENGTH } from "@formd/shared";
import type { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { buildCommentInboxFromThreads } from "../comments";
import type { DocumentService } from "../documents";
import type { WorkspaceEventHub } from "../events";
import { parseDocumentQueryFilters, type AppMiddleware, type AppVariables } from "./shared";

const nullableFolderIdSchema = z.union([z.string().refine(isFolderId), z.null()]);

const createDocumentSchema = z.object({
  title: z.string().optional().default("未命名文档"),
  content: z.string().max(MAX_CONTENT_LENGTH).optional().default(""),
  folderId: nullableFolderIdSchema.optional().default(null),
});

const updateDocumentSchema = z
  .object({
    title: z.string().optional(),
    folderId: nullableFolderIdSchema.optional(),
  })
  .refine((data) => data.title !== undefined || data.folderId !== undefined);

const updateDocumentStateSchema = z
  .object({
    pinned: z.boolean().optional(),
    favorited: z.boolean().optional(),
  })
  .refine((data) => data.pinned !== undefined || data.favorited !== undefined);

export function registerDocumentRoutes(
  app: Hono<{ Variables: AppVariables }>,
  documents: DocumentService,
  middlewares: {
    requireAuth: AppMiddleware;
    limitJsonBody: AppMiddleware;
    parseJsonBody: AppMiddleware;
  },
  events: WorkspaceEventHub,
) {
  const { requireAuth, limitJsonBody, parseJsonBody } = middlewares;

  app.get("/api/comment-inbox", requireAuth, async (c) => {
    const user = c.get("user");
    const entries = await documents.listCommentInboxThreads(user.id);

    return c.json(buildCommentInboxFromThreads(user.name, entries));
  });

  app.get("/api/documents", requireAuth, async (c) => {
    const filters = parseDocumentQueryFilters(c);
    if ("error" in filters) return c.json({ error: filters.error }, 400);

    return c.json(await documents.list(c.get("user").id, filters));
  });

  app.post("/api/documents", requireAuth, limitJsonBody, parseJsonBody, async (c) => {
    const parsed = createDocumentSchema.safeParse(c.get("jsonBody"));

    if (!parsed.success) {
      return c.json({ error: "标题或正文格式错误，正文最多 100 万字符" }, 400);
    }

    const { title, content, folderId } = parsed.data;
    const userId = c.get("user").id;
    const created = await documents.create(userId, title, content, folderId);
    events.emitToUser(userId, { type: "documents" });

    return c.json(created, 201);
  });

  const requireDocument = createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
    const id = c.req.param("id");

    if (!id || !isDocumentId(id) || !(await documents.has(id))) {
      return c.json({ error: "文档不存在" }, 404);
    }

    await next();
  });

  app.use("/api/documents/:id", requireAuth, requireDocument);
  app.use("/api/documents/:id/*", requireAuth, requireDocument);

  app.patch("/api/documents/:id", limitJsonBody, parseJsonBody, async (c) => {
    const parsed = updateDocumentSchema.safeParse(c.get("jsonBody"));
    if (!parsed.success) return c.json({ error: "无效的标题或目录" }, 400);

    const id = c.req.param("id");
    const userId = c.get("user").id;
    const meta = await documents.update(id, userId, parsed.data);
    if (!meta) return c.json({ error: "文档不存在" }, 404);

    if (parsed.data.title !== undefined) {
      const members = await documents.listMembers(id, userId).catch(() => []);
      events.emitToUsers([userId, ...members.map((m) => m.userId)], { type: "documents" });
    } else {
      events.emitToUser(userId, { type: "documents" });
    }

    return c.json(meta);
  });

  app.patch("/api/documents/:id/state", limitJsonBody, parseJsonBody, async (c) => {
    const parsed = updateDocumentStateSchema.safeParse(c.get("jsonBody"));

    if (!parsed.success) {
      return c.json({ error: "请提供有效的 pinned 或 favorited 布尔值" }, 400);
    }

    const userId = c.get("user").id;
    const meta = await documents.setUserState(userId, c.req.param("id"), parsed.data);
    if (!meta) return c.json({ error: "文档不存在" }, 404);
    events.emitToUser(userId, { type: "documents" });

    return c.json(meta);
  });

  app.get("/api/documents/:id", async (c) => {
    const id = c.req.param("id");
    const role = await documents.resolveRole(id, c.get("user").id);
    if (!role) return c.json({ error: "无权访问此文档" }, 403);
    const ydoc = await documents.getYDoc(id);
    if (!ydoc) return c.json({ error: "文档不存在" }, 404);

    return c.json({ content: ydoc.getText("content").toString(), role });
  });

  app.delete("/api/documents/:id", async (c) => {
    const id = c.req.param("id");
    const userId = c.get("user").id;
    const members = await documents.listMembers(id, userId).catch(() => []);
    const deleted = await documents.remove(id, userId);
    if (!deleted) return c.json({ error: "文档不存在" }, 404);
    events.emitToUsers([userId, ...members.map((m) => m.userId)], { type: "documents" });

    return c.json({ ok: true });
  });
}
