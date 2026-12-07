import { randomBytes } from "node:crypto";
import type * as Y from "yjs";
import type {
  CollaboratorRole,
  DocumentMember,
  DocumentRole,
  PublicShareAccess,
  PublicShareState,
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

  async function getPublicShare(documentId: string, actorId: string): Promise<PublicShareState> {
    const meta = await getMeta(documentId);
    if (!meta) throw new HttpError("文档不存在", 404);
    if (meta.ownerId !== actorId) throw new HttpError("只有文档所有者可以管理公开访问", 403);
    const share = await store.getPublicShare(documentId);

    return share
      ? { access: share.role, token: share.token, updatedAt: share.updatedAt }
      : { access: "off", token: null, updatedAt: null };
  }

  async function setPublicShare(
    documentId: string,
    actorId: string,
    access: PublicShareAccess,
  ): Promise<{ state: PublicShareState; revokedTokens: string[] }> {
    const meta = await getMeta(documentId);
    if (!meta) throw new HttpError("文档不存在", 404);
    if (meta.ownerId !== actorId) throw new HttpError("只有文档所有者可以管理公开访问", 403);

    if (access === "off") {
      const deleted = await store.deletePublicShare(documentId);

      return {
        state: { access: "off", token: null, updatedAt: null },
        revokedTokens: deleted ? [deleted.token] : [],
      };
    }

    const existing = await store.getPublicShare(documentId);
    const updated = await store.upsertPublicShare({
      documentId,
      token: existing?.token ?? randomBytes(24).toString("base64url"),
      role: access,
      updatedAt: new Date().toISOString(),
    });
    // Disconnect existing WS connections when role changes (e.g. editor -> viewer)
    const revokedTokens = existing && existing.role !== access ? [existing.token] : [];

    return {
      state: { access: updated.role, token: updated.token, updatedAt: updated.updatedAt },
      revokedTokens,
    };
  }

  async function resetPublicShare(
    documentId: string,
    actorId: string,
  ): Promise<{ state: PublicShareState; revokedTokens: string[] }> {
    const meta = await getMeta(documentId);
    if (!meta) throw new HttpError("文档不存在", 404);
    if (meta.ownerId !== actorId) throw new HttpError("只有文档所有者可以重置公开链接", 403);
    const existing = await store.getPublicShare(documentId);
    const updated = await store.upsertPublicShare({
      documentId,
      token: randomBytes(24).toString("base64url"),
      role: existing?.role ?? "viewer",
      updatedAt: new Date().toISOString(),
    });

    return {
      state: { access: updated.role, token: updated.token, updatedAt: updated.updatedAt },
      revokedTokens: existing ? [existing.token] : [],
    };
  }

  async function getSharedDocument(token: string): Promise<SharedDocumentView | null> {
    const share = await store.findPublicShareByToken(token);
    if (!share) return null;
    const [meta, ydoc] = await Promise.all([getMeta(share.documentId), getYDoc(share.documentId)]);
    if (!meta || !ydoc) return null;

    return {
      id: meta.id,
      title: meta.title,
      content: ydoc.getText("content").toString(),
      role: share.role,
      updatedAt: meta.updatedAt,
    };
  }

  return {
    listMembers,
    addMember,
    updateMemberRole,
    removeMember,
    getPublicShare,
    setPublicShare,
    resetPublicShare,
    getSharedDocument,
  };
}
