import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { createMiddleware } from "hono/factory";
import type { AuthService } from "./auth";
import type { DocumentService } from "./documents";
import { createWorkspaceEvents, registerEventRoutes, type WorkspaceEventHub } from "./events";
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

  // Better Auth routes
  app.on(["POST", "GET"], "/api/auth/*", (c) => auth.handler(c.req.raw));

  // Domain routes
  const middlewares = { requireAuth, limitJsonBody, parseJsonBody };
  registerEventRoutes(app, events, requireAuth);
  registerFolderRoutes(app, store, documents, middlewares, events);
  registerTokenRoutes(app, store, middlewares);
  registerSearchRoutes(app, documents, requireAuth);
  registerDocumentRoutes(app, documents, middlewares, events);
  registerSharingRoutes(app, documents, middlewares, collaboration, events);
  registerVersionRoutes(app, documents, middlewares);

  app.onError((error, c) => {
    if (error instanceof HttpError) return c.json({ error: error.message }, error.status);
    console.error(error);

    return c.json({ error: "服务器请求失败" }, 500);
  });

  return app;
}
