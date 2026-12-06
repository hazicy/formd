import { isCollaboratorRole } from "@formd/shared";
import type { Hono } from "hono";
import { z } from "zod";
import type { DocumentService } from "../documents";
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

const createShareLinkSchema = z.object({
  expiresAt: z
    .union([z.string().refine((val) => !Number.isNaN(Date.parse(val))), z.null()])
    .optional()
    .default(null),
});

export function registerSharingRoutes(
  app: Hono<{ Variables: AppVariables }>,
  documents: DocumentService,
  middlewares: {
    limitJsonBody: AppMiddleware;
    parseJsonBody: AppMiddleware;
  },
  collaboration?: CollaborationAccessHooks,
) {
  const { limitJsonBody, parseJsonBody } = middlewares;

  app.get("/api/documents/:id/members", async (c) => {
    return c.json(await documents.listMembers(c.req.param("id"), c.get("user").id));
  });

  app.post("/api/documents/:id/members", limitJsonBody, parseJsonBody, async (c) => {
    const parsed = addMemberSchema.safeParse(c.get("jsonBody"));
    if (!parsed.success) return c.json({ error: "请提供有效的邮箱与协作者角色" }, 400);

    const member = await documents.addMember(
      c.req.param("id"),
      c.get("user").id,
      parsed.data.email,
      parsed.data.role,
    );

    return c.json(member, 201);
  });

  app.patch("/api/documents/:id/members/:userId", limitJsonBody, parseJsonBody, async (c) => {
    const parsed = updateMemberRoleSchema.safeParse(c.get("jsonBody"));
    if (!parsed.success) return c.json({ error: "请提供有效的协作者角色" }, 400);

    const documentId = c.req.param("id");
    const targetUserId = c.req.param("userId");
    const member = await documents.updateMemberRole(
      documentId,
      c.get("user").id,
      targetUserId,
      parsed.data.role,
    );
    collaboration?.disconnectUser(documentId, targetUserId);

    return c.json(member);
  });

  app.delete("/api/documents/:id/members/:userId", async (c) => {
    const documentId = c.req.param("id");
    const targetUserId = c.req.param("userId");
    const removed = await documents.removeMember(documentId, c.get("user").id, targetUserId);
    if (!removed) return c.json({ error: "协作者不存在" }, 404);
    collaboration?.disconnectUser(documentId, targetUserId);

    return c.json({ ok: true });
  });

  app.get("/api/documents/:id/share-links", async (c) => {
    return c.json(await documents.listShareLinks(c.req.param("id"), c.get("user").id));
  });

  app.post("/api/documents/:id/share-links", limitJsonBody, parseJsonBody, async (c) => {
    const parsed = createShareLinkSchema.safeParse(c.get("jsonBody"));
    if (!parsed.success) return c.json({ error: "无效的过期时间" }, 400);

    const link = await documents.createShareLink(
      c.req.param("id"),
      c.get("user").id,
      parsed.data.expiresAt,
    );

    return c.json(link, 201);
  });

  app.delete("/api/documents/:id/share-links/:linkId", async (c) => {
    const documentId = c.req.param("id");
    const { revoked, token } = await documents.revokeShareLink(
      documentId,
      c.get("user").id,
      c.req.param("linkId"),
    );
    if (!revoked) return c.json({ error: "分享链接不存在" }, 404);
    if (token) collaboration?.disconnectShareToken(documentId, token);

    return c.json({ ok: true });
  });
}
