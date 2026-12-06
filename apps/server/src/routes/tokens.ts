import { createHash, randomBytes, randomUUID } from "node:crypto";
import { isFolderId } from "@formd/shared";
import type { Hono } from "hono";
import type { AppStore } from "../storage/index";
import type { AppMiddleware, AppVariables } from "./shared";

export function registerTokenRoutes(
  app: Hono<{ Variables: AppVariables }>,
  store: AppStore,
  middlewares: {
    requireAuth: AppMiddleware;
    limitJsonBody: AppMiddleware;
    parseJsonBody: AppMiddleware;
  },
) {
  const { requireAuth, limitJsonBody, parseJsonBody } = middlewares;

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
}
