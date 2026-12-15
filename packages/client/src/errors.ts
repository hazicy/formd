import { ApiError } from "./api";

export type ApiErrorKind =
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "rate_limited"
  | "network"
  | "unknown";

const NETWORK_ERROR_RE = /fetch failed|network\s?error|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EAI_AGAIN/i;

export function classifyError(error: unknown): ApiErrorKind {
  if (error instanceof ApiError) {
    if (error.status === 401) return "unauthorized";
    if (error.status === 403) return "forbidden";
    if (error.status === 404) return "not_found";
    if (error.status === 429) return "rate_limited";
  }

  const raw = error instanceof Error ? error.message : String(error);
  if (NETWORK_ERROR_RE.test(raw)) return "network";

  return "unknown";
}
