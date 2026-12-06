import { and, desc, eq, isNull } from "drizzle-orm";
import type { AppStore } from "../index";
import { apiTokensTable, user } from "../schema";
import type { PgDb } from "./shared";

type TokensStoreMethods = Pick<
  AppStore,
  "listApiTokens" | "createApiToken" | "revokeApiToken" | "resolveApiToken"
>;

export function createPgTokensRepo(db: PgDb): TokensStoreMethods {
  return {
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
  };
}
