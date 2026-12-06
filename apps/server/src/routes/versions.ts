import { MAX_TITLE_LENGTH } from "@formd/shared";
import type { Hono } from "hono";
import { z } from "zod";
import type { DocumentService } from "../documents";
import type { AppMiddleware, AppVariables } from "./shared";

const createVersionSchema = z.object({
  label: z
    .union([z.string().trim().max(MAX_TITLE_LENGTH), z.null()])
    .optional()
    .default(null),
});

export function registerVersionRoutes(
  app: Hono<{ Variables: AppVariables }>,
  documents: DocumentService,
  middlewares: {
    limitJsonBody: AppMiddleware;
    parseJsonBody: AppMiddleware;
  },
) {
  const { limitJsonBody, parseJsonBody } = middlewares;

  app.get("/api/documents/:id/versions", async (c) => {
    return c.json(await documents.listVersions(c.req.param("id"), c.get("user").id));
  });

  app.post("/api/documents/:id/versions", limitJsonBody, parseJsonBody, async (c) => {
    const parsed = createVersionSchema.safeParse(c.get("jsonBody"));
    if (!parsed.success) return c.json({ error: "无效的版本备注" }, 400);

    const version = await documents.createVersion(
      c.req.param("id"),
      c.get("user").id,
      parsed.data.label || null,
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
}
