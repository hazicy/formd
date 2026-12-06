import { isFolderId, type User } from "@formd/shared";
import type { Context, MiddlewareHandler } from "hono";

export interface AppVariables {
  jsonBody: Record<string, unknown>;
  user: User;
}

export type AppContext = Context<{ Variables: AppVariables }>;
export type AppMiddleware = MiddlewareHandler<{ Variables: AppVariables }>;

export function parseBooleanQuery(value: string | undefined): boolean | undefined {
  if (value === undefined) return undefined;
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;

  return undefined;
}

export function parseDocumentQueryFilters(c: AppContext) {
  const pinned = parseBooleanQuery(c.req.query("pinned"));
  const favorited = parseBooleanQuery(c.req.query("favorited"));
  const rawScope = c.req.query("scope");
  let scope: "all" | "owned" | "shared" | undefined;

  if (rawScope !== undefined) {
    if (rawScope === "all" || rawScope === "owned" || rawScope === "shared") {
      scope = rawScope;
    } else {
      return { error: "无效的范围参数" as const };
    }
  }

  const rawFolderId = c.req.query("folderId");
  let folderId: string | null | undefined = undefined;

  if (rawFolderId !== undefined) {
    if (rawFolderId === "root" || rawFolderId === "") {
      folderId = null;
    } else if (isFolderId(rawFolderId)) {
      folderId = rawFolderId;
    } else {
      return { error: "无效的目录参数" as const };
    }
  }

  return { pinned, favorited, folderId, scope };
}
