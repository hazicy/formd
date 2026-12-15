import { isFolderId, MAX_TITLE_LENGTH } from "@formd/shared";
import type { Hono } from "hono";
import { z } from "zod";
import type { DocumentService } from "../documents";
import type { WorkspaceEventHub } from "../events";
import type { AppMiddleware, AppVariables } from "./shared";

const folderNameSchema = z.string().trim().min(1).max(MAX_TITLE_LENGTH);
const nullableFolderIdSchema = z.union([z.string().refine(isFolderId), z.null()]);

const createFolderSchema = z.object({
  name: folderNameSchema,
  parentId: nullableFolderIdSchema.optional().default(null),
});

const updateFolderSchema = z
  .object({
    name: folderNameSchema.optional(),
    parentId: nullableFolderIdSchema.optional(),
  })
  .refine((data) => data.name !== undefined || data.parentId !== undefined);

export function registerFolderRoutes(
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

  app.get("/api/folders", requireAuth, async (c) =>
    c.json(await documents.listFolders(c.get("user").id)),
  );

  app.post("/api/folders", requireAuth, limitJsonBody, parseJsonBody, async (c) => {
    const parsed = createFolderSchema.safeParse(c.get("jsonBody"));
    if (!parsed.success) return c.json({ error: "无效的文件夹名称或父目录" }, 400);

    const userId = c.get("user").id;
    const folder = await documents.createFolder(userId, parsed.data.name, parsed.data.parentId);
    events.emitToUser(userId, { type: "folders" });

    return c.json(folder, 201);
  });

  app.patch("/api/folders/:id", requireAuth, limitJsonBody, parseJsonBody, async (c) => {
    const id = c.req.param("id");
    if (!isFolderId(id)) return c.json({ error: "文件夹不存在" }, 404);

    const parsed = updateFolderSchema.safeParse(c.get("jsonBody"));
    if (!parsed.success) return c.json({ error: "无效的文件夹名称或父目录" }, 400);

    const userId = c.get("user").id;
    const folder = await documents.updateFolder(id, userId, parsed.data);
    events.emitToUser(userId, { type: "folders" });

    return c.json(folder);
  });

  app.delete("/api/folders/:id", requireAuth, async (c) => {
    const id = c.req.param("id");
    if (!isFolderId(id)) return c.json({ error: "文件夹不存在" }, 404);
    const userId = c.get("user").id;
    const parentId = await documents.deleteFolder(id, userId);
    events.emitToUser(userId, { type: "folders" });
    events.emitToUser(userId, { type: "documents" });

    return c.json({ ok: true, parentId });
  });
}
