import { randomUUID } from "node:crypto";
import { isFolderId, MAX_TITLE_LENGTH } from "@formd/shared";
import type { Hono } from "hono";
import { z } from "zod";
import type { DocumentService } from "../documents";
import type { AppStore } from "../storage/index";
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
  store: AppStore,
  documents: DocumentService,
  middlewares: {
    requireAuth: AppMiddleware;
    limitJsonBody: AppMiddleware;
    parseJsonBody: AppMiddleware;
  },
) {
  const { requireAuth, limitJsonBody, parseJsonBody } = middlewares;

  app.get("/api/folders", requireAuth, async (c) =>
    c.json(await store.listFolders(c.get("user").id)),
  );

  app.post("/api/folders", requireAuth, limitJsonBody, parseJsonBody, async (c) => {
    const parsed = createFolderSchema.safeParse(c.get("jsonBody"));
    if (!parsed.success) return c.json({ error: "无效的文件夹名称或父目录" }, 400);

    const now = new Date().toISOString();

    return c.json(
      await store.createFolder({
        id: randomUUID(),
        ownerId: c.get("user").id,
        name: parsed.data.name,
        parentId: parsed.data.parentId,
        createdAt: now,
        updatedAt: now,
      }),
      201,
    );
  });

  app.patch("/api/folders/:id", requireAuth, limitJsonBody, parseJsonBody, async (c) => {
    const id = c.req.param("id");
    if (!isFolderId(id)) return c.json({ error: "文件夹不存在" }, 404);

    const parsed = updateFolderSchema.safeParse(c.get("jsonBody"));
    if (!parsed.success) return c.json({ error: "无效的文件夹名称或父目录" }, 400);

    return c.json(await store.updateFolder(id, c.get("user").id, parsed.data));
  });

  app.delete("/api/folders/:id", requireAuth, async (c) => {
    const id = c.req.param("id");
    if (!isFolderId(id)) return c.json({ error: "文件夹不存在" }, 404);
    const parentId = await documents.deleteFolder(id, c.get("user").id);

    return c.json({ ok: true, parentId });
  });
}
