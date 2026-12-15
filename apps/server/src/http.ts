import { isDocumentId } from "@formd/shared";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { createMiddleware } from "hono/factory";
import type { AuthService } from "./auth";
import type { DocumentService } from "./documents";
import { createWorkspaceEvents, registerEventRoutes, type WorkspaceEventHub } from "./events";
import { logger, type Logger } from "./logger";
import { createRateLimiter } from "./rate-limit";
import { registerDocumentRoutes } from "./routes/documents";
import { registerFolderRoutes } from "./routes/folders";
import { registerSearchRoutes } from "./routes/search";
import type { AppVariables } from "./routes/shared";
import { registerSharingRoutes } from "./routes/sharing";
import { registerTokenRoutes } from "./routes/tokens";
import { registerVersionRoutes } from "./routes/versions";
import { HttpError, type AppStore } from "./storage/index";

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
  events: WorkspaceEventHub = createWorkspaceEvents(),
  log: Logger = logger,
) {
  const app = new Hono<{ Variables: AppVariables }>();

  app.use("/api/*", async (c, next) => {
    if (c.req.path === "/api/health") return next();
    const start = performance.now();
    await next();
    const durationMs = Math.round((performance.now() - start) * 100) / 100;
    const status = c.res.status;
    const userId = c.get("user")?.id;
    const fields = {
      method: c.req.method,
      path: c.req.path,
      status,
      durationMs,
      ...(userId ? { userId } : {}),
    };

    if (status >= 500) log.error("http_request", fields);
    else if (status >= 400) log.warn("http_request", fields);
    else log.info("http_request", fields);
  });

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

  const requireDocument = createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
    const id = c.req.param("id");

    if (!id || !isDocumentId(id) || !(await documents.has(id))) {
      return c.json({ error: "文档不存在" }, 404);
    }

    await next();
  });

  // Rate limiters for public & expensive endpoints
  const authRateLimit = createRateLimiter({ windowMs: 60_000, max: 60, keyPrefix: "auth" });
  const sharedRateLimit = createRateLimiter({ windowMs: 60_000, max: 60, keyPrefix: "shared" });
  const searchRateLimit = createRateLimiter({ windowMs: 60_000, max: 60, keyPrefix: "search" });

  // Public routes
  app.get("/api/health", (c) => c.json({ ok: true }));

  // Better Auth routes
  app.use("/api/auth/*", authRateLimit);
  app.on(["POST", "GET"], "/api/auth/*", (c) => auth.handler(c.req.raw));

  // Rate limit public share & search endpoints
  app.use("/api/shared/:token", sharedRateLimit);
  app.use("/api/search", searchRateLimit);

  // Shared middleware for all /api/documents/:id* routes (documents, sharing, versions)
  app.use("/api/documents/:id", requireAuth, requireDocument);
  app.use("/api/documents/:id/*", requireAuth, requireDocument);

  // Domain routes
  const middlewares = { requireAuth, limitJsonBody, parseJsonBody };
  registerEventRoutes(app, events, requireAuth);
  registerFolderRoutes(app, documents, middlewares, events);
  registerTokenRoutes(app, store, middlewares);
  registerSearchRoutes(app, documents, requireAuth);
  registerDocumentRoutes(app, documents, middlewares, events);
  registerSharingRoutes(app, documents, middlewares, collaboration, events);
  registerVersionRoutes(app, documents, middlewares);

  app.onError((error, c) => {
    if (error instanceof HttpError) return c.json({ error: error.message }, error.status);
    log.error("http_error", {
      method: c.req.method,
      path: c.req.path,
      userId: c.get("user")?.id,
      error,
    });

    return c.json({ error: "服务器请求失败" }, 500);
  });

  return app;
}
