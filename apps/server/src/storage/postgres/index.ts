import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { and, desc, eq, ilike, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import type {
  CommentMessage,
  DocumentMeta,
  DocumentRole,
  RelativeSelection,
  UserDocumentState,
} from "@formd/shared";
import {
  authSchema,
  documentCommentThreadsTable,
  documentMembersTable,
  documentsTable,
  foldersTable,
  userDocumentStatesTable,
} from "../schema";
import {
  folderRemoval,
  HttpError,
  toUserDocumentState,
  validateFolder,
  type AppStore,
  type ListDocumentsFilter,
} from "../index";
import { pgErrorCode } from "./shared";
import { createPgSharingRepo } from "./sharing";
import { createPgTokensRepo } from "./tokens";
import { createPgVersionsRepo } from "./versions";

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

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function buildDocumentAccessConditions(userId: string, options: ListDocumentsFilter = {}): SQL[] {
  const conditions: SQL[] = [];
  const scope = options.scope ?? "all";

  if (scope === "owned") {
    conditions.push(eq(documentsTable.ownerId, userId));
  } else if (scope === "shared") {
    conditions.push(
      and(ne(documentsTable.ownerId, userId), isNotNull(documentMembersTable.userId))!,
    );
  } else {
    conditions.push(
      or(eq(documentsTable.ownerId, userId), isNotNull(documentMembersTable.userId))!,
    );
  }

  if (options.folderId !== undefined) {
    conditions.push(eq(documentsTable.ownerId, userId));
    conditions.push(
      options.folderId === null
        ? isNull(documentsTable.folderId)
        : eq(documentsTable.folderId, options.folderId),
    );
  }

  if (options.pinned === true) conditions.push(isNotNull(userDocumentStatesTable.pinnedAt));
  else if (options.pinned === false) conditions.push(isNull(userDocumentStatesTable.pinnedAt));

  if (options.favorited === true) conditions.push(isNotNull(userDocumentStatesTable.favoritedAt));
  else if (options.favorited === false)
    conditions.push(isNull(userDocumentStatesTable.favoritedAt));

  return conditions;
}

export function createPostgresStore(connectionString: string): AppStore {
  const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 5000 });
  pool.on("error", (error) => console.error("Formd: PostgreSQL 连接异常", error));
  const db = drizzle(pool, { schema: authSchema });

  type FolderTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

  function writeFolders<T>(ownerId: string, operation: (tx: FolderTransaction) => Promise<T>) {
    return db.transaction(
      async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${ownerId}))`);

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

    async getDocument(id) {
      const [row] = await db
        .select()
        .from(documentsTable)
        .where(eq(documentsTable.id, id))
        .limit(1);

      return row ? datesToIso(row) : null;
    },

    async getDocumentMeta(id) {
      const [row] = await db
        .select({
          id: documentsTable.id,
          ownerId: documentsTable.ownerId,
          title: documentsTable.title,
          excerpt: documentsTable.excerpt,
          folderId: documentsTable.folderId,
          createdAt: documentsTable.createdAt,
          updatedAt: documentsTable.updatedAt,
        })
        .from(documentsTable)
        .where(eq(documentsTable.id, id))
        .limit(1);

      return row ? datesToIso(row) : null;
    },

    async listDocumentsForUser(userId, options = {}) {
      const conditions = buildDocumentAccessConditions(userId, options);
      const rows = await db
        .select({
          id: documentsTable.id,
          ownerId: documentsTable.ownerId,
          title: documentsTable.title,
          excerpt: documentsTable.excerpt,
          folderId: documentsTable.folderId,
          createdAt: documentsTable.createdAt,
          updatedAt: documentsTable.updatedAt,
          memberRole: documentMembersTable.role,
          pinnedAt: userDocumentStatesTable.pinnedAt,
          favoritedAt: userDocumentStatesTable.favoritedAt,
        })
        .from(documentsTable)
        .leftJoin(
          documentMembersTable,
          and(
            eq(documentMembersTable.documentId, documentsTable.id),
            eq(documentMembersTable.userId, userId),
          ),
        )
        .leftJoin(
          userDocumentStatesTable,
          and(
            eq(userDocumentStatesTable.documentId, documentsTable.id),
            eq(userDocumentStatesTable.userId, userId),
          ),
        )
        .where(and(...conditions))
        .orderBy(
          sql`${userDocumentStatesTable.pinnedAt} desc nulls last`,
          desc(documentsTable.updatedAt),
        );

      return rows.map((row): DocumentMeta => {
        const state = toUserDocumentState({
          pinnedAt: row.pinnedAt ? row.pinnedAt.toISOString() : null,
          favoritedAt: row.favoritedAt ? row.favoritedAt.toISOString() : null,
        });
        const role: DocumentRole =
          row.ownerId === userId ? "owner" : ((row.memberRole as DocumentRole) ?? "viewer");

        return {
          id: row.id,
          ownerId: row.ownerId,
          title: row.title,
          excerpt: row.excerpt,
          folderId: row.folderId,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
          ...state,
          role,
        };
      });
    },

    async searchDocumentsForUser(userId, terms, options = {}) {
      const conditions = buildDocumentAccessConditions(userId, options);

      for (const term of terms) {
        const pattern = `%${escapeLike(term)}%`;
        conditions.push(
          or(ilike(documentsTable.title, pattern), ilike(documentsTable.contentText, pattern))!,
        );
      }

      const rows = await db
        .select({
          id: documentsTable.id,
          ownerId: documentsTable.ownerId,
          title: documentsTable.title,
          excerpt: documentsTable.excerpt,
          contentText: documentsTable.contentText,
          folderId: documentsTable.folderId,
          createdAt: documentsTable.createdAt,
          updatedAt: documentsTable.updatedAt,
          memberRole: documentMembersTable.role,
          pinnedAt: userDocumentStatesTable.pinnedAt,
          favoritedAt: userDocumentStatesTable.favoritedAt,
        })
        .from(documentsTable)
        .leftJoin(
          documentMembersTable,
          and(
            eq(documentMembersTable.documentId, documentsTable.id),
            eq(documentMembersTable.userId, userId),
          ),
        )
        .leftJoin(
          userDocumentStatesTable,
          and(
            eq(userDocumentStatesTable.documentId, documentsTable.id),
            eq(userDocumentStatesTable.userId, userId),
          ),
        )
        .where(and(...conditions));

      return rows.map((row) => {
        const state = toUserDocumentState({
          pinnedAt: row.pinnedAt ? row.pinnedAt.toISOString() : null,
          favoritedAt: row.favoritedAt ? row.favoritedAt.toISOString() : null,
        });
        const role: DocumentRole =
          row.ownerId === userId ? "owner" : ((row.memberRole as DocumentRole) ?? "viewer");

        return {
          meta: {
            id: row.id,
            ownerId: row.ownerId,
            title: row.title,
            excerpt: row.excerpt,
            folderId: row.folderId,
            createdAt: row.createdAt.toISOString(),
            updatedAt: row.updatedAt.toISOString(),
            ...state,
            role,
          },
          contentText: row.contentText,
        };
      });
    },

    async upsertDocument(doc) {
      const row = datesToPg(doc);
      const { title, excerpt, contentText, updatedAt, state, folderId } = row;

      try {
        await db.insert(documentsTable).values(row).onConflictDoUpdate({
          target: documentsTable.id,
          set: { title, excerpt, contentText, updatedAt, state, folderId },
        });
      } catch (error) {
        if (pgErrorCode(error) === "23503") throw new HttpError("文件夹不存在", 404);
        throw error;
      }
    },

    async replaceUnresolvedCommentThreads(documentId, threads) {
      const now = new Date();
      await db.transaction(async (tx) => {
        await tx
          .delete(documentCommentThreadsTable)
          .where(eq(documentCommentThreadsTable.documentId, documentId));

        if (threads.length > 0) {
          await tx.insert(documentCommentThreadsTable).values(
            threads.map((thread) => ({
              documentId,
              threadId: thread.threadId,
              anchorJson: thread.anchor ? JSON.stringify(thread.anchor) : null,
              messagesJson: JSON.stringify(thread.messages),
              updatedAt: now,
            })),
          );
        }
      });
    },

    async listUnresolvedCommentThreadsForUser(userId) {
      const rows = await db
        .select({
          documentId: documentCommentThreadsTable.documentId,
          documentTitle: documentsTable.title,
          threadId: documentCommentThreadsTable.threadId,
          anchorJson: documentCommentThreadsTable.anchorJson,
          messagesJson: documentCommentThreadsTable.messagesJson,
        })
        .from(documentCommentThreadsTable)
        .innerJoin(documentsTable, eq(documentCommentThreadsTable.documentId, documentsTable.id))
        .leftJoin(
          documentMembersTable,
          and(
            eq(documentMembersTable.documentId, documentsTable.id),
            eq(documentMembersTable.userId, userId),
          ),
        )
        .where(or(eq(documentsTable.ownerId, userId), isNotNull(documentMembersTable.userId)));

      return rows.map((row) => ({
        documentId: row.documentId,
        documentTitle: row.documentTitle,
        thread: {
          threadId: row.threadId,
          anchor: row.anchorJson ? (JSON.parse(row.anchorJson) as RelativeSelection) : null,
          messages: JSON.parse(row.messagesJson) as CommentMessage[],
        },
      }));
    },

    async updateDocumentMeta(meta) {
      try {
        await db
          .update(documentsTable)
          .set({
            title: meta.title,
            folderId: meta.folderId,
            updatedAt: new Date(meta.updatedAt),
          })
          .where(eq(documentsTable.id, meta.id));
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
      return writeFolders(folder.ownerId, async (tx) => {
        const folders = (
          await tx.select().from(foldersTable).where(eq(foldersTable.ownerId, folder.ownerId))
        ).map(datesToIso);
        validateFolder(folders, folder);
        await tx.insert(foldersTable).values(datesToPg(folder));

        return folder;
      });
    },

    updateFolder(id, ownerId, changes) {
      return writeFolders(ownerId, async (tx) => {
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
      return writeFolders(ownerId, async (tx) => {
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

    ...createPgSharingRepo(db),
    ...createPgVersionsRepo(db),
    ...createPgTokensRepo(db),

    close: () => pool.end(),
  };
}
