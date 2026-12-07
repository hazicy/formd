import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { DocumentVersionMeta, VersionSource } from "@formd/shared";
import { HttpError, type AppStore } from "../index";
import { documentVersionsTable, user } from "../schema";
import { pgErrorCode, type PgDb } from "./shared";

type VersionsStoreMethods = Pick<
  AppStore,
  "listDocumentVersions" | "getDocumentVersion" | "createDocumentVersion" | "pruneAutoVersions"
>;

export function createPgVersionsRepo(db: PgDb): VersionsStoreMethods {
  return {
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
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${version.documentId}))`);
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
  };
}
