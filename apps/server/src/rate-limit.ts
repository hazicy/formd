import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import type { AppVariables } from "./routes/shared";

interface Bucket {
  count: number;
  resetAt: number;
}

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  keyPrefix?: string;
  keyGenerator?: (c: Context<{ Variables: AppVariables }>) => string;
  message?: string;
}

function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  return "unknown";
}

export function createRateLimiter(options: RateLimitOptions) {
  const { windowMs, max, keyPrefix = "rl", message = "请求过于频繁，请稍后再试" } = options;
  const buckets = new Map<string, Bucket>();
  const cleanup = setInterval(
    () => {
      const now = Date.now();

      for (const [key, bucket] of buckets) {
        if (bucket.resetAt <= now) buckets.delete(key);
      }
    },
    Math.max(windowMs, 60_000),
  );
  cleanup.unref?.();

  return createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
    const now = Date.now();
    const rawKey = options.keyGenerator ? options.keyGenerator(c) : getClientIp(c.req.raw.headers);
    const key = `${keyPrefix}:${rawKey}`;

    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, max - bucket.count);
    const resetSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));

    c.header("X-RateLimit-Limit", String(max));
    c.header("X-RateLimit-Remaining", String(remaining));
    c.header("X-RateLimit-Reset", String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > max) {
      c.header("Retry-After", String(resetSeconds));

      return c.json({ error: message }, 429);
    }

    await next();
  });
}
