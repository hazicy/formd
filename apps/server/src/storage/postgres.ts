import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import type {
  CollaboratorRole,
  DocumentMember,
  DocumentShareLink,
  DocumentVersionMeta,
  UserDocumentState,
  VersionSource,
} from "@formd/shared";
import {
  apiTokensTable,
  authSchema,
  documentMembersTable,
  documentShareLinksTable,
  documentsTable,
  documentVersionsTable,
  foldersTable,
  user,
  userDocumentStatesTable,
} from "./schema";
import {
  folderRemoval,
  HttpError,
  toUserDocumentState,
  validateFolder,
  type AppStore,
} from "./index";

function datesToIso<T extends { createdAt: Date; updatedAt: Date }>(row: T) {
  const { createdAt, updatedAt, ...fields } = row;

  return {
    ...fields,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

function datesToPg<T extends { createdAt: string; updatedAt: string }>(row: T) {
  const { createdAt, updatedAt, ...fields } = row;

  return {
    ...fields,
    createdAt: new Date(createdAt),
    updatedAt: new Date(updatedAt),
  };
}

function pgErrorCode(error: unknown): string | undefined {
  if (!(error instanceof Error)) return undefined;
  if ("code" in error && typeof error.code === "string") return error.code;

  return pgErrorCode(error.cause);
}

export function createPostgresStore(connectionString: string): AppStore {
  const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 5000 });
  pool.on("error", (error) => console.error("Formd: PostgreSQL 连接异常", error));
  const db = drizzle(pool, { schema: authSchema });

  type FolderTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

  function writeFolders<T>(operation: (tx: FolderTransaction) => Promise<T>) {
    return db.transaction(
      async (tx) => {
        await tx.execute(sql`lock table folders in share row exclusive mode`);

        return operation(tx);
      },
      { isolationLevel: "read committed" },
    );
  }

  return {
    authDatabase: drizzleAdapter(db, {
      provider: "pg",
      schema: authSchema,
    }),

    async loadDocuments() {
      return (await db.select().from(documentsTable)).map(datesToIso);
    },

    async upsertDocument(doc) {
      const row = datesToPg(doc);
      const { title, updatedAt, state, folderId } = row;

      try {
        await db.insert(documentsTable).values(row).onConflictDoUpdate({
          target: documentsTable.id,
          set: { title, updatedAt, state, folderId },
        });
      } catch (error) {
        if (pgErrorCode(error) === "23503") throw new HttpError("文件夹不存在", 404);
        throw error;
      }
    },

    async deleteDocument(id) {
      await db.delete(documentsTable).where(eq(documentsTable.id, id));
    },

    async listUserDocumentStates(userId) {
      const rows = await db
        .select()
        .from(userDocumentStatesTable)
        .where(eq(userDocumentStatesTable.userId, userId));
      const map = new Map<string, UserDocumentState>();

      for (const row of rows) {
        map.set(
          row.documentId,
          toUserDocumentState({
            pinnedAt: row.pinnedAt ? row.pinnedAt.toISOString() : null,
            favoritedAt: row.favoritedAt ? row.favoritedAt.toISOString() : null,
          }),
        );
      }

      return map;
    },

    async getUserDocumentState(userId, documentId) {
      const [row] = await db
        .select()
        .from(userDocumentStatesTable)
        .where(
          and(
            eq(userDocumentStatesTable.userId, userId),
            eq(userDocumentStatesTable.documentId, documentId),
          ),
        )
        .limit(1);

      return toUserDocumentState(
        row
          ? {
              pinnedAt: row.pinnedAt ? row.pinnedAt.toISOString() : null,
              favoritedAt: row.favoritedAt ? row.favoritedAt.toISOString() : null,
            }
          : null,
      );
    },

    async setUserDocumentState(userId, documentId, changes) {
      const now = new Date();

      return db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(userDocumentStatesTable)
          .where(
            and(
              eq(userDocumentStatesTable.userId, userId),
              eq(userDocumentStatesTable.documentId, documentId),
            ),
          )
          .limit(1);

        const nextPinnedAt =
          changes.pinned === undefined
            ? (existing?.pinnedAt ?? null)
            : changes.pinned
              ? (existing?.pinnedAt ?? now)
              : null;

        const nextFavoritedAt =
          changes.favorited === undefined
            ? (existing?.favoritedAt ?? null)
            : changes.favorited
              ? (existing?.favoritedAt ?? now)
              : null;

        if (nextPinnedAt === null && nextFavoritedAt === null) {
          if (existing) {
            await tx
              .delete(userDocumentStatesTable)
              .where(
                and(
                  eq(userDocumentStatesTable.userId, userId),
                  eq(userDocumentStatesTable.documentId, documentId),
                ),
              );
          }

          return toUserDocumentState(null);
        }

        try {
          await tx
            .insert(userDocumentStatesTable)
            .values({
              userId,
              documentId,
              pinnedAt: nextPinnedAt,
              favoritedAt: nextFavoritedAt,
              updatedAt: now,
            })
            .onConflictDoUpdate({
              target: [userDocumentStatesTable.userId, userDocumentStatesTable.documentId],
              set: {
                pinnedAt: nextPinnedAt,
                favoritedAt: nextFavoritedAt,
                updatedAt: now,
              },
            });
        } catch (error) {
          if (pgErrorCode(error) === "23503") throw new HttpError("文档不存在", 404);
          throw error;
        }

        return toUserDocumentState({
          pinnedAt: nextPinnedAt ? nextPinnedAt.toISOString() : null,
          favoritedAt: nextFavoritedAt ? nextFavoritedAt.toISOString() : null,
        });
      });
    },

    async listFolders(ownerId) {
      return (
        await db
          .select()
          .from(foldersTable)
          .where(eq(foldersTable.ownerId, ownerId))
          .orderBy(foldersTable.name)
      ).map(datesToIso);
    },

    createFolder(folder) {
      return writeFolders(async (tx) => {
        const folders = (
          await tx.select().from(foldersTable).where(eq(foldersTable.ownerId, folder.ownerId))
        ).map(datesToIso);
        validateFolder(folders, folder);
        await tx.insert(foldersTable).values(datesToPg(folder));

        return folder;
      });
    },

    updateFolder(id, ownerId, changes) {
      return writeFolders(async (tx) => {
        const folders = (
          await tx.select().from(foldersTable).where(eq(foldersTable.ownerId, ownerId))
        ).map(datesToIso);
        const previous = folders.find((entry) => entry.id === id);
        if (!previous) throw new HttpError("文件夹不存在", 404);
        const folder = {
          ...previous,
          ...changes,
          updatedAt: new Date().toISOString(),
        };
        validateFolder(folders, folder);
        await tx
          .update(foldersTable)
          .set(datesToPg(folder))
          .where(and(eq(foldersTable.id, id), eq(foldersTable.ownerId, ownerId)));

        return folder;
      });
    },

    deleteFolder(id, ownerId) {
      return writeFolders(async (tx) => {
        await tx
          .select({ id: foldersTable.id })
          .from(foldersTable)
          .where(and(eq(foldersTable.id, id), eq(foldersTable.ownerId, ownerId)))
          .for("update");
        const folders = (
          await tx.select().from(foldersTable).where(eq(foldersTable.ownerId, ownerId))
        ).map(datesToIso);
        const { parentId, moved } = folderRemoval(folders, id, ownerId);

        for (const folder of moved) {
          await tx
            .update(foldersTable)
            .set({
              parentId,
              name: folder.name,
              updatedAt: new Date(folder.updatedAt),
            })
            .where(eq(foldersTable.id, folder.id));
        }

        await tx
          .update(documentsTable)
          .set({ folderId: parentId })
          .where(eq(documentsTable.folderId, id));
        await tx
          .delete(foldersTable)
          .where(and(eq(foldersTable.id, id), eq(foldersTable.ownerId, ownerId)));

        return parentId;
      });
    },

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
        role: "viewer",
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
        role: "viewer",
        createdBy: row.createdBy,
        expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
        revokedAt: null,
        createdAt: row.createdAt.toISOString(),
      };
    },

    async listDocumentVersions(documentId) {
      const rows = await db
        .select({
          id: documentVersionsTable.id,
          documentId: documentVersionsTable.documentId,
          versionNumber: documentVersionsTable.versionNumber,
          title: documentVersionsTable.title,
          source: documentVersionsTable.source,
          label: documentVersionsTable.label,
          createdBy: documentVersionsTable.createdBy,
          createdByName: user.name,
          createdAt: documentVersionsTable.createdAt,
        })
        .from(documentVersionsTable)
        .leftJoin(user, eq(documentVersionsTable.createdBy, user.id))
        .where(eq(documentVersionsTable.documentId, documentId))
        .orderBy(desc(documentVersionsTable.versionNumber));

      return rows.map((row): DocumentVersionMeta => ({
        id: row.id,
        documentId: row.documentId,
        versionNumber: row.versionNumber,
        title: row.title,
        source: row.source as VersionSource,
        label: row.label,
        createdBy: row.createdBy,
        createdByName: row.createdByName ?? null,
        createdAt: row.createdAt.toISOString(),
      }));
    },

    async getDocumentVersion(documentId, versionId) {
      const [row] = await db
        .select({
          id: documentVersionsTable.id,
          documentId: documentVersionsTable.documentId,
          versionNumber: documentVersionsTable.versionNumber,
          title: documentVersionsTable.title,
          state: documentVersionsTable.state,
          source: documentVersionsTable.source,
          label: documentVersionsTable.label,
          createdBy: documentVersionsTable.createdBy,
          createdByName: user.name,
          createdAt: documentVersionsTable.createdAt,
        })
        .from(documentVersionsTable)
        .leftJoin(user, eq(documentVersionsTable.createdBy, user.id))
        .where(
          and(
            eq(documentVersionsTable.documentId, documentId),
            eq(documentVersionsTable.id, versionId),
          ),
        )
        .limit(1);
      if (!row) return null;

      return {
        id: row.id,
        documentId: row.documentId,
        versionNumber: row.versionNumber,
        title: row.title,
        state: row.state,
        source: row.source as VersionSource,
        label: row.label,
        createdBy: row.createdBy,
        createdByName: row.createdByName ?? null,
        createdAt: row.createdAt.toISOString(),
      };
    },

    async createDocumentVersion(version) {
      return db.transaction(async (tx) => {
        const [latest] = await tx
          .select({ maxNum: sql<number>`coalesce(max(${documentVersionsTable.versionNumber}), 0)` })
          .from(documentVersionsTable)
          .where(eq(documentVersionsTable.documentId, version.documentId));
        const versionNumber = Number(latest?.maxNum ?? 0) + 1;

        try {
          await tx.insert(documentVersionsTable).values({
            id: version.id,
            documentId: version.documentId,
            versionNumber,
            title: version.title,
            state: version.state,
            source: version.source,
            label: version.label,
            createdBy: version.createdBy,
            createdAt: new Date(version.createdAt),
          });
        } catch (error) {
          if (pgErrorCode(error) === "23503") throw new HttpError("文档不存在", 404);
          throw error;
        }

        let createdByName: string | null = null;

        if (version.createdBy) {
          const [author] = await tx
            .select({ name: user.name })
            .from(user)
            .where(eq(user.id, version.createdBy))
            .limit(1);
          createdByName = author?.name ?? null;
        }

        return {
          id: version.id,
          documentId: version.documentId,
          versionNumber,
          title: version.title,
          source: version.source,
          label: version.label,
          createdBy: version.createdBy,
          createdByName,
          createdAt: version.createdAt,
        };
      });
    },

    async pruneAutoVersions(documentId, keepCount) {
      const autoRows = await db
        .select({ id: documentVersionsTable.id })
        .from(documentVersionsTable)
        .where(
          and(
            eq(documentVersionsTable.documentId, documentId),
            eq(documentVersionsTable.source, "auto"),
          ),
        )
        .orderBy(desc(documentVersionsTable.versionNumber));
      const toDelete = autoRows.slice(keepCount).map((r) => r.id);

      if (toDelete.length > 0) {
        await db.delete(documentVersionsTable).where(inArray(documentVersionsTable.id, toDelete));
      }
    },

    async listApiTokens(userId) {
      const rows = await db
        .select()
        .from(apiTokensTable)
        .where(and(eq(apiTokensTable.userId, userId), isNull(apiTokensTable.revokedAt)))
        .orderBy(desc(apiTokensTable.createdAt));

      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        tokenPrefix: row.tokenPrefix,
        createdAt: row.createdAt.toISOString(),
        lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
        expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
      }));
    },

    async createApiToken(input) {
      await db.insert(apiTokensTable).values({
        id: input.id,
        userId: input.userId,
        name: input.name,
        tokenHash: input.tokenHash,
        tokenPrefix: input.tokenPrefix,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        createdAt: new Date(input.createdAt),
      });

      return {
        id: input.id,
        name: input.name,
        tokenPrefix: input.tokenPrefix,
        createdAt: input.createdAt,
        lastUsedAt: null,
        expiresAt: input.expiresAt,
      };
    },

    async revokeApiToken(id, userId) {
      const updated = await db
        .update(apiTokensTable)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(apiTokensTable.id, id),
            eq(apiTokensTable.userId, userId),
            isNull(apiTokensTable.revokedAt),
          ),
        )
        .returning({ id: apiTokensTable.id });

      return updated.length > 0;
    },

    async resolveApiToken(tokenHash) {
      const [row] = await db
        .select({
          tokenId: apiTokensTable.id,
          expiresAt: apiTokensTable.expiresAt,
          revokedAt: apiTokensTable.revokedAt,
          userId: user.id,
          email: user.email,
          name: user.name,
          avatarColor: user.avatarColor,
          image: user.image,
          emailVerified: user.emailVerified,
          createdAt: user.createdAt,
          updatedAt: user.updatedAt,
        })
        .from(apiTokensTable)
        .innerJoin(user, eq(apiTokensTable.userId, user.id))
        .where(eq(apiTokensTable.tokenHash, tokenHash))
        .limit(1);

      if (!row || row.revokedAt) return null;
      if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) return null;

      void db
        .update(apiTokensTable)
        .set({ lastUsedAt: new Date() })
        .where(eq(apiTokensTable.id, row.tokenId))
        .catch(() => {});

      return {
        tokenId: row.tokenId,
        user: {
          id: row.userId,
          email: row.email,
          name: row.name,
          avatarColor: row.avatarColor ?? null,
          image: row.image ?? null,
          emailVerified: row.emailVerified,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        },
      };
    },

    close: () => pool.end(),
  };
}
