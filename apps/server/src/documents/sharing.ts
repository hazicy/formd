import { randomBytes, randomUUID } from "node:crypto";
import type * as Y from "yjs";
import type {
  CollaboratorRole,
  DocumentMember,
  DocumentRole,
  DocumentShareLink,
  SharedDocumentView,
} from "@formd/shared";
import { HttpError, type AppStore, type StoredDocumentMeta } from "../storage/index";

export interface DocumentSharingContext {
  store: AppStore;
  getMeta(documentId: string): Promise<StoredDocumentMeta | null>;
  getYDoc(documentId: string): Promise<Y.Doc | undefined>;
  resolveRole(documentId: string, userId: string): Promise<DocumentRole | null>;
}

export function createDocumentSharingOps(ctx: DocumentSharingContext) {
  const { store, getMeta, getYDoc, resolveRole } = ctx;

  async function listMembers(documentId: string, userId: string): Promise<DocumentMember[]> {
    const meta = await getMeta(documentId);
    if (!meta) throw new HttpError("文档不存在", 404);
    const role = await resolveRole(documentId, userId);
    if (!role) throw new HttpError("无权访问此文档", 403);
    const [owner, collaborators] = await Promise.all([
      store.findUserById(meta.ownerId),
      store.listDocumentMembers(documentId),
    ]);
    const list: DocumentMember[] = [];

    if (owner) {
      list.push({
        documentId,
        userId: owner.id,
        email: owner.email,
        name: owner.name,
        avatarColor: owner.avatarColor ?? null,
        role: "owner",
        createdAt: meta.createdAt,
        updatedAt: meta.updatedAt,
      });
    }

    list.push(...collaborators);

    return list;
  }

  async function addMember(
    documentId: string,
    actorId: string,
    email: string,
    role: CollaboratorRole,
  ): Promise<DocumentMember> {
    const meta = await getMeta(documentId);
    if (!meta) throw new HttpError("文档不存在", 404);
    if (meta.ownerId !== actorId) throw new HttpError("只有文档所有者可以管理协作者", 403);
    const target = await store.findUserByEmail(email);
    if (!target) throw new HttpError("未找到该邮箱对应的注册用户", 404);
    if (target.id === meta.ownerId) throw new HttpError("文档所有者无需添加为协作者", 409);

    return store.upsertDocumentMember({
      documentId,
      userId: target.id,
      role,
      invitedBy: actorId,
    });
  }

  async function updateMemberRole(
    documentId: string,
    actorId: string,
    targetUserId: string,
    role: CollaboratorRole,
  ): Promise<DocumentMember> {
    const meta = await getMeta(documentId);
    if (!meta) throw new HttpError("文档不存在", 404);
    if (meta.ownerId !== actorId) throw new HttpError("只有文档所有者可以管理协作者", 403);
    if (targetUserId === meta.ownerId) throw new HttpError("不能修改文档所有者的角色", 409);
    const existing = await store.getDocumentMemberRole(documentId, targetUserId);
    if (!existing) throw new HttpError("协作者不存在", 404);

    return store.upsertDocumentMember({
      documentId,
      userId: targetUserId,
      role,
      invitedBy: actorId,
    });
  }

  async function removeMember(
    documentId: string,
    actorId: string,
    targetUserId: string,
  ): Promise<boolean> {
    const meta = await getMeta(documentId);
    if (!meta) throw new HttpError("文档不存在", 404);
    if (targetUserId === meta.ownerId) throw new HttpError("不能移除文档所有者", 409);

    if (meta.ownerId !== actorId && actorId !== targetUserId) {
      throw new HttpError("无权移除此协作者", 403);
    }

    return store.removeDocumentMember(documentId, targetUserId);
  }

  async function listShareLinks(documentId: string, actorId: string): Promise<DocumentShareLink[]> {
    const meta = await getMeta(documentId);
    if (!meta) throw new HttpError("文档不存在", 404);
    if (meta.ownerId !== actorId) throw new HttpError("只有文档所有者可以管理分享链接", 403);

    return store.listShareLinks(documentId);
  }

  async function createShareLink(
    documentId: string,
    actorId: string,
    expiresAt: string | null = null,
  ): Promise<DocumentShareLink> {
    const meta = await getMeta(documentId);
    if (!meta) throw new HttpError("文档不存在", 404);
    if (meta.ownerId !== actorId) throw new HttpError("只有文档所有者可以创建分享链接", 403);
    const link: DocumentShareLink = {
      id: randomUUID(),
      documentId,
      token: randomBytes(24).toString("base64url"),
      role: "viewer",
      createdBy: actorId,
      expiresAt,
      revokedAt: null,
      createdAt: new Date().toISOString(),
    };

    return store.createShareLink(link);
  }

  async function revokeShareLink(
    documentId: string,
    actorId: string,
    linkId: string,
  ): Promise<{ revoked: boolean; token?: string }> {
    const meta = await getMeta(documentId);
    if (!meta) throw new HttpError("文档不存在", 404);
    if (meta.ownerId !== actorId) throw new HttpError("只有文档所有者可以吊销分享链接", 403);
    const links = await store.listShareLinks(documentId);
    const target = links.find((l) => l.id === linkId);
    const revoked = await store.revokeShareLink(documentId, linkId);

    return { revoked, token: target?.token };
  }

  async function getSharedDocument(token: string): Promise<SharedDocumentView | null> {
    const link = await store.findActiveShareLinkByToken(token);
    if (!link) return null;
    const [meta, ydoc] = await Promise.all([getMeta(link.documentId), getYDoc(link.documentId)]);
    if (!meta || !ydoc) return null;

    return {
      id: meta.id,
      title: meta.title,
      content: ydoc.getText("content").toString(),
      role: "viewer",
      updatedAt: meta.updatedAt,
    };
  }

  return {
    listMembers,
    addMember,
    updateMemberRole,
    removeMember,
    listShareLinks,
    createShareLink,
    revokeShareLink,
    getSharedDocument,
  };
}
