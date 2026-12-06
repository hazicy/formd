import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { authSchema } from "../schema";

export type PgDb = NodePgDatabase<typeof authSchema>;

export function pgErrorCode(error: unknown): string | undefined {
  if (!(error instanceof Error)) return undefined;
  if ("code" in error && typeof error.code === "string") return error.code;

  return pgErrorCode(error.cause);
}
