import type { Hono } from "hono";
import type { DocumentService } from "../documents";
import { searchDocuments } from "../search";
import {
  parseDocumentQueryFilters,
  type AppMiddleware,
  type AppVariables,
} from "./shared";

export function registerSearchRoutes(
  app: Hono<{ Variables: AppVariables }>,
  documents: DocumentService,
  requireAuth: AppMiddleware,
) {
  app.get("/api/search", requireAuth, async (c) => {
    const q = c.req.query("q")?.trim() ?? "";
    if (!q) return c.json([]);
    if (q.length > 200) return c.json({ error: "搜索关键词过长" }, 400);

    const filters = parseDocumentQueryFilters(c);
    if ("error" in filters) return c.json({ error: filters.error }, 400);

    const rawLimit = c.req.query("limit");
    const limit = rawLimit !== undefined ? Number.parseInt(rawLimit, 10) : undefined;

    if (limit !== undefined && (!Number.isFinite(limit) || limit < 1)) {
      return c.json({ error: "无效的 limit 参数" }, 400);
    }

    return c.json(
      await searchDocuments(documents, c.get("user").id, q, {
        ...filters,
        limit,
      }),
    );
  });
}
