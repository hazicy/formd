import { randomUUID } from "node:crypto";
import { isUuid } from "@formd/shared";
import type { Hono } from "hono";
import { z } from "zod";
import { generateApiToken } from "../auth";
import type { AppStore } from "../storage/index";
import type { AppMiddleware, AppVariables } from "./shared";

const createTokenSchema = z.object({
  name: z
    .string({ message: "Token 名称必须在 1 到 80 个字符之间" })
    .trim()
    .min(1, "Token 名称必须在 1 到 80 个字符之间")
    .max(80, "Token 名称必须在 1 到 80 个字符之间"),
  expiresAt: z
    .union([z.string(), z.null()], { message: "无效的过期时间" })
    .optional()
    .default(null)
    .transform((val, ctx) => {
      if (val === null) return null;
      const parsed = new Date(val);

      if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "过期时间必须是未来的有效时间" });

        return z.NEVER;
      }

      return parsed.toISOString();
    }),
});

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
    const parsed = createTokenSchema.safeParse(c.get("jsonBody"));

    if (!parsed.success) {
      return c.json({ error: parsed.error.issues[0]?.message ?? "无效的请求参数" }, 400);
    }

    const { token, tokenHash, tokenPrefix } = generateApiToken();
    const meta = await store.createApiToken({
      id: randomUUID(),
      userId: c.get("user").id,
      name: parsed.data.name,
      tokenHash,
      tokenPrefix,
      expiresAt: parsed.data.expiresAt,
      createdAt: new Date().toISOString(),
    });

    return c.json({ ...meta, token }, 201);
  });

  app.delete("/api/tokens/:id", requireAuth, async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return c.json({ error: "Token 不存在" }, 404);
    const ok = await store.revokeApiToken(id, c.get("user").id);
    if (!ok) return c.json({ error: "Token 不存在" }, 404);

    return c.json({ ok: true });
  });
}
