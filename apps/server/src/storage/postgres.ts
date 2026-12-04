import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { and, eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import type { UserDocumentState } from '@formd/shared';
import {
  authSchema,
  documentsTable,
  foldersTable,
  userDocumentStatesTable,
} from './schema.js';
import {
  folderRemoval,
  StorageConflict,
  toUserDocumentState,
  validateFolder,
  type AppStore,
} from './index.js';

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
  if ('code' in error && typeof error.code === 'string') return error.code;
  return pgErrorCode(error.cause);
}

export function createPostgresStore(connectionString: string): AppStore {
  const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 5000 });
  pool.on('error', (error) =>
    console.error('Formd: PostgreSQL 连接异常', error),
  );
  const db = drizzle(pool, { schema: authSchema });
  type FolderTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

  function writeFolders<T>(operation: (tx: FolderTransaction) => Promise<T>) {
    return db.transaction(
      async (tx) => {
        await tx.execute(sql`lock table folders in share row exclusive mode`);
        return operation(tx);
      },
      { isolationLevel: 'read committed' },
    );
  }

  return {
    authDatabase: drizzleAdapter(db, {
      provider: 'pg',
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
        if (pgErrorCode(error) === '23503')
          throw new StorageConflict('文件夹不存在', 404);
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
              favoritedAt: row.favoritedAt
                ? row.favoritedAt.toISOString()
                : null,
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
              target: [
                userDocumentStatesTable.userId,
                userDocumentStatesTable.documentId,
              ],
              set: {
                pinnedAt: nextPinnedAt,
                favoritedAt: nextFavoritedAt,
                updatedAt: now,
              },
            });
        } catch (error) {
          if (pgErrorCode(error) === '23503')
            throw new StorageConflict('文档不存在', 404);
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
          await tx
            .select()
            .from(foldersTable)
            .where(eq(foldersTable.ownerId, folder.ownerId))
        ).map(datesToIso);
        validateFolder(folders, folder);
        await tx.insert(foldersTable).values(datesToPg(folder));
        return folder;
      });
    },

    updateFolder(id, ownerId, changes) {
      return writeFolders(async (tx) => {
        const folders = (
          await tx
            .select()
            .from(foldersTable)
            .where(eq(foldersTable.ownerId, ownerId))
        ).map(datesToIso);
        const previous = folders.find((entry) => entry.id === id);
        if (!previous) throw new StorageConflict('文件夹不存在', 404);
        const folder = {
          ...previous,
          ...changes,
          updatedAt: new Date().toISOString(),
        };
        validateFolder(folders, folder);
        await tx
          .update(foldersTable)
          .set(datesToPg(folder))
          .where(
            and(eq(foldersTable.id, id), eq(foldersTable.ownerId, ownerId)),
          );
        return folder;
      });
    },

    deleteFolder(id, ownerId) {
      return writeFolders(async (tx) => {
        await tx
          .select({ id: foldersTable.id })
          .from(foldersTable)
          .where(
            and(eq(foldersTable.id, id), eq(foldersTable.ownerId, ownerId)),
          )
          .for('update');
        const folders = (
          await tx
            .select()
            .from(foldersTable)
            .where(eq(foldersTable.ownerId, ownerId))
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
          .where(
            and(eq(foldersTable.id, id), eq(foldersTable.ownerId, ownerId)),
          );
        return parentId;
      });
    },

    close: () => pool.end(),
  };
}
