import { isCollaboratorRole } from "@formd/shared";
import type { Hono } from "hono";
import { z } from "zod";
import type { DocumentService } from "../documents";
import type { WorkspaceEventHub } from "../events";
import type { CollaborationAccessHooks } from "../http";
import type { AppMiddleware, AppVariables } from "./shared";

const collaboratorRoleSchema = z.string().refine(isCollaboratorRole);

const addMemberSchema = z.object({
  email: z.string().trim().min(1),
  role: collaboratorRoleSchema,
});

const updateMemberRoleSchema = z.object({
  role: collaboratorRoleSchema,
});

const setPublicShareSchema = z.object({
  access: z.enum(["off", "viewer", "editor"]),
});

export function registerSharingRoutes(
  app: Hono<{ Variables: AppVariables }>,
  documents: DocumentService,
  middlewares: {
    limitJsonBody: AppMiddleware;
    parseJsonBody: AppMiddleware;
  },
  collaboration: CollaborationAccessHooks | undefined,
  events: WorkspaceEventHub,
) {
  const { limitJsonBody, parseJsonBody } = middlewares;

  app.get("/api/shared/:token", async (c) => {
    const token = c.req.param("token")?.trim();
    if (!token || token.length > 128) return c.json({ error: "分享链接无效或已过期" }, 404);
    const shared = await documents.getSharedDocument(token);
    if (!shared) return c.json({ error: "分享链接无效或已过期" }, 404);

    return c.json(shared);
  });

  app.get("/api/documents/:id/members", async (c) => {
    return c.json(await documents.listMembers(c.req.param("id"), c.get("user").id));
  });

  app.post("/api/documents/:id/members", limitJsonBody, parseJsonBody, async (c) => {
    const parsed = addMemberSchema.safeParse(c.get("jsonBody"));
    if (!parsed.success) return c.json({ error: "请提供有效的邮箱与协作者角色" }, 400);

    const userId = c.get("user").id;
    const member = await documents.addMember(
      c.req.param("id"),
      userId,
      parsed.data.email,
      parsed.data.role,
    );
    events.emitToUsers([userId, member.userId], { type: "documents" });

    return c.json(member, 201);
  });

  app.patch("/api/documents/:id/members/:userId", limitJsonBody, parseJsonBody, async (c) => {
    const parsed = updateMemberRoleSchema.safeParse(c.get("jsonBody"));
    if (!parsed.success) return c.json({ error: "请提供有效的协作者角色" }, 400);

    const documentId = c.req.param("id");
    const targetUserId = c.req.param("userId");
    const userId = c.get("user").id;
    const member = await documents.updateMemberRole(
      documentId,
      userId,
      targetUserId,
      parsed.data.role,
    );
    collaboration?.disconnectUser(documentId, targetUserId);
    events.emitToUsers([userId, targetUserId], { type: "documents" });

    return c.json(member);
  });

  app.delete("/api/documents/:id/members/:userId", async (c) => {
    const documentId = c.req.param("id");
    const targetUserId = c.req.param("userId");
    const userId = c.get("user").id;
    const removed = await documents.removeMember(documentId, userId, targetUserId);
    if (!removed) return c.json({ error: "协作者不存在" }, 404);
    collaboration?.disconnectUser(documentId, targetUserId);
    events.emitToUsers([userId, targetUserId], { type: "documents" });

    return c.json({ ok: true });
  });

  app.get("/api/documents/:id/public-share", async (c) => {
    return c.json(await documents.getPublicShare(c.req.param("id"), c.get("user").id));
  });

  app.put("/api/documents/:id/public-share", limitJsonBody, parseJsonBody, async (c) => {
    const parsed = setPublicShareSchema.safeParse(c.get("jsonBody"));
    if (!parsed.success) return c.json({ error: "无效的公开访问权限" }, 400);

    const documentId = c.req.param("id");
    const { state, revokedTokens } = await documents.setPublicShare(
      documentId,
      c.get("user").id,
      parsed.data.access,
    );
    for (const token of revokedTokens) collaboration?.disconnectShareToken(documentId, token);

    return c.json(state);
  });

  app.post("/api/documents/:id/public-share/reset", async (c) => {
    const documentId = c.req.param("id");
    const { state, revokedTokens } = await documents.resetPublicShare(documentId, c.get("user").id);
    for (const token of revokedTokens) collaboration?.disconnectShareToken(documentId, token);

    return c.json(state);
  });
}
