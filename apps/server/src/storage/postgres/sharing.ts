import { and, eq, sql } from "drizzle-orm";
import type { CollaboratorRole, DocumentMember } from "@formd/shared";
import { HttpError, type AppStore, type StoredPublicShare } from "../index";
import { documentMembersTable, documentPublicSharesTable, user } from "../schema";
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
  | "getPublicShare"
  | "upsertPublicShare"
  | "deletePublicShare"
  | "findPublicShareByToken"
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

    async getPublicShare(documentId) {
      const [row] = await db
        .select()
        .from(documentPublicSharesTable)
        .where(eq(documentPublicSharesTable.documentId, documentId))
        .limit(1);
      if (!row) return null;

      return {
        documentId: row.documentId,
        token: row.token,
        role: row.role as CollaboratorRole,
        updatedAt: row.updatedAt.toISOString(),
      };
    },

    async upsertPublicShare(share) {
      const updatedAt = new Date(share.updatedAt);

      try {
        await db
          .insert(documentPublicSharesTable)
          .values({
            documentId: share.documentId,
            token: share.token,
            role: share.role,
            updatedAt,
          })
          .onConflictDoUpdate({
            target: documentPublicSharesTable.documentId,
            set: {
              token: share.token,
              role: share.role,
              updatedAt,
            },
          });
      } catch (error) {
        if (pgErrorCode(error) === "23503") throw new HttpError("文档不存在", 404);
        throw error;
      }

      return share;
    },

    async deletePublicShare(documentId) {
      const [deleted] = await db
        .delete(documentPublicSharesTable)
        .where(eq(documentPublicSharesTable.documentId, documentId))
        .returning();
      if (!deleted) return null;

      return {
        documentId: deleted.documentId,
        token: deleted.token,
        role: deleted.role as CollaboratorRole,
        updatedAt: deleted.updatedAt.toISOString(),
      } satisfies StoredPublicShare;
    },

    async findPublicShareByToken(token) {
      const [row] = await db
        .select()
        .from(documentPublicSharesTable)
        .where(eq(documentPublicSharesTable.token, token))
        .limit(1);
      if (!row) return null;

      return {
        documentId: row.documentId,
        token: row.token,
        role: row.role as CollaboratorRole,
        updatedAt: row.updatedAt.toISOString(),
      };
    },
  };
}
