import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { CollaboratorRole, DocumentMember, DocumentShareLink } from "@formd/shared";
import { HttpError, type AppStore } from "../index";
import { documentMembersTable, documentShareLinksTable, user } from "../schema";
import { pgErrorCode, type PgDb } from "./shared";

type SharingStoreMethods = Pick<
  AppStore,
  | "findUserByEmail"
  | "findUserById"
  | "listDocumentMembers"
  | "listUserMemberships"
  | "getDocumentMemberRole"
  | "upsertDocumentMember"
  | "removeDocumentMember"
  | "listShareLinks"
  | "createShareLink"
  | "revokeShareLink"
  | "findActiveShareLinkByToken"
>;

export function createPgSharingRepo(db: PgDb): SharingStoreMethods {
  return {
    async findUserByEmail(email) {
      const normalized = email.trim().toLowerCase();
      const [row] = await db
        .select({
          id: user.id,
          email: user.email,
          name: user.name,
          avatarColor: user.avatarColor,
        })
        .from(user)
        .where(sql`lower(${user.email}) = ${normalized}`)
        .limit(1);

      return row ?? null;
    },

    async findUserById(id) {
      const [row] = await db
        .select({
          id: user.id,
          email: user.email,
          name: user.name,
          avatarColor: user.avatarColor,
        })
        .from(user)
        .where(eq(user.id, id))
        .limit(1);

      return row ?? null;
    },

    async listDocumentMembers(documentId) {
      const rows = await db
        .select({
          documentId: documentMembersTable.documentId,
          userId: documentMembersTable.userId,
          role: documentMembersTable.role,
          createdAt: documentMembersTable.createdAt,
          updatedAt: documentMembersTable.updatedAt,
          email: user.email,
          name: user.name,
          avatarColor: user.avatarColor,
        })
        .from(documentMembersTable)
        .innerJoin(user, eq(documentMembersTable.userId, user.id))
        .where(eq(documentMembersTable.documentId, documentId))
        .orderBy(documentMembersTable.createdAt);

      return rows.map((row): DocumentMember => ({
        documentId: row.documentId,
        userId: row.userId,
        email: row.email,
        name: row.name,
        avatarColor: row.avatarColor,
        role: row.role as CollaboratorRole,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      }));
    },

    async listUserMemberships(userId) {
      const rows = await db
        .select({
          documentId: documentMembersTable.documentId,
          role: documentMembersTable.role,
        })
        .from(documentMembersTable)
        .where(eq(documentMembersTable.userId, userId));
      const map = new Map<string, CollaboratorRole>();
      for (const row of rows) map.set(row.documentId, row.role as CollaboratorRole);

      return map;
    },

    async getDocumentMemberRole(documentId, userId) {
      const [row] = await db
        .select({ role: documentMembersTable.role })
        .from(documentMembersTable)
        .where(
          and(
            eq(documentMembersTable.documentId, documentId),
            eq(documentMembersTable.userId, userId),
          ),
        )
        .limit(1);

      return row ? (row.role as CollaboratorRole) : null;
    },

    async upsertDocumentMember({ documentId, userId, role, invitedBy }) {
      const now = new Date();

      try {
        await db
          .insert(documentMembersTable)
          .values({
            documentId,
            userId,
            role,
            invitedBy,
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [documentMembersTable.documentId, documentMembersTable.userId],
            set: { role, updatedAt: now },
          });
      } catch (error) {
        if (pgErrorCode(error) === "23503") throw new HttpError("文档或用户不存在", 404);
        throw error;
      }

      const [row] = await db
        .select({
          documentId: documentMembersTable.documentId,
          userId: documentMembersTable.userId,
          role: documentMembersTable.role,
          createdAt: documentMembersTable.createdAt,
          updatedAt: documentMembersTable.updatedAt,
          email: user.email,
          name: user.name,
          avatarColor: user.avatarColor,
        })
        .from(documentMembersTable)
        .innerJoin(user, eq(documentMembersTable.userId, user.id))
        .where(
          and(
            eq(documentMembersTable.documentId, documentId),
            eq(documentMembersTable.userId, userId),
          ),
        )
        .limit(1);
      if (!row) throw new HttpError("用户不存在", 404);

      return {
        documentId: row.documentId,
        userId: row.userId,
        email: row.email,
        name: row.name,
        avatarColor: row.avatarColor,
        role: row.role as CollaboratorRole,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      };
    },

    async removeDocumentMember(documentId, userId) {
      const deleted = await db
        .delete(documentMembersTable)
        .where(
          and(
            eq(documentMembersTable.documentId, documentId),
            eq(documentMembersTable.userId, userId),
          ),
        )
        .returning({ userId: documentMembersTable.userId });

      return deleted.length > 0;
    },

    async listShareLinks(documentId) {
      const rows = await db
        .select()
        .from(documentShareLinksTable)
        .where(
          and(
            eq(documentShareLinksTable.documentId, documentId),
            isNull(documentShareLinksTable.revokedAt),
          ),
        )
        .orderBy(desc(documentShareLinksTable.createdAt));

      return rows.map((row): DocumentShareLink => ({
        id: row.id,
        documentId: row.documentId,
        token: row.token,
        role: row.role as DocumentShareLink["role"],
        createdBy: row.createdBy,
        expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
        revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
        createdAt: row.createdAt.toISOString(),
      }));
    },

    async createShareLink(link) {
      try {
        await db.insert(documentShareLinksTable).values({
          id: link.id,
          documentId: link.documentId,
          token: link.token,
          role: link.role,
          createdBy: link.createdBy,
          expiresAt: link.expiresAt ? new Date(link.expiresAt) : null,
          revokedAt: link.revokedAt ? new Date(link.revokedAt) : null,
          createdAt: new Date(link.createdAt),
        });
      } catch (error) {
        if (pgErrorCode(error) === "23503") throw new HttpError("文档不存在", 404);
        throw error;
      }

      return link;
    },

    async revokeShareLink(documentId, linkId) {
      const updated = await db
        .update(documentShareLinksTable)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(documentShareLinksTable.id, linkId),
            eq(documentShareLinksTable.documentId, documentId),
            isNull(documentShareLinksTable.revokedAt),
          ),
        )
        .returning({ id: documentShareLinksTable.id });

      return updated.length > 0;
    },

    async findActiveShareLinkByToken(token) {
      const [row] = await db
        .select()
        .from(documentShareLinksTable)
        .where(
          and(eq(documentShareLinksTable.token, token), isNull(documentShareLinksTable.revokedAt)),
        )
        .limit(1);
      if (!row) return null;
      if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) return null;

      return {
        id: row.id,
        documentId: row.documentId,
        token: row.token,
        role: row.role as DocumentShareLink["role"],
        createdBy: row.createdBy,
        expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
        revokedAt: null,
        createdAt: row.createdAt.toISOString(),
      };
    },
  };
}
