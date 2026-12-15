import { createHash, randomBytes } from "node:crypto";
import { betterAuth } from "better-auth";
import { bearer } from "better-auth/plugins";
import type { User } from "@formd/shared";
import type { AppStore } from "./storage/index";

const API_TOKEN_PREFIX = "fmd_";

export function hashApiToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export function generateApiToken(): { token: string; tokenHash: string; tokenPrefix: string } {
  const token = `${API_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;

  return {
    token,
    tokenHash: hashApiToken(token),
    tokenPrefix: token.slice(0, 12),
  };
}

export function createAuthService(
  store: AppStore,
  options: {
    trustedOrigins: string[];
    secret?: string;
    baseURL?: string;
  },
) {
  const secret = options.secret || process.env.BETTER_AUTH_SECRET;

  if (!secret && process.env.NODE_ENV === "production") {
    throw new Error("BETTER_AUTH_SECRET must be set in production");
  }

  const rawBaseURL = options.baseURL || process.env.BETTER_AUTH_URL;
  const baseURL =
    rawBaseURL ||
    (process.env.NODE_ENV === "production"
      ? undefined
      : {
          allowedHosts: ["localhost:*", "127.0.0.1:*"],
          fallback: `http://localhost:${process.env.PORT || 3001}`,
        });
  const isHttps = rawBaseURL?.startsWith("https://") || process.env.NODE_ENV === "production";

  const auth = betterAuth({
    database: store.authDatabase,
    ...(baseURL ? { baseURL } : {}),
    secret: secret || "formd-dev-secret-change-me-in-production-32bytes",
    trustedOrigins: options.trustedOrigins,
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 6,
    },
    user: {
      additionalFields: {
        avatarColor: {
          type: "string",
          required: false,
        },
      },
    },
    ...(isHttps
      ? {
          advanced: {
            defaultCookieAttributes: {
              sameSite: "none",
              secure: true,
            },
          },
        }
      : {}),
    plugins: [bearer()],
  });

  return {
    handler: (request: Request) => auth.handler(request),

    async getSession(headers: Headers): Promise<{ sessionId: string; user: User } | null> {
      const authHeader = headers.get("authorization")?.trim();

      if (authHeader?.toLowerCase().startsWith(`bearer ${API_TOKEN_PREFIX}`)) {
        const rawToken = authHeader.slice(7).trim();
        const tokenHash = hashApiToken(rawToken);
        const resolved = await store.resolveApiToken(tokenHash);
        if (!resolved) return null;

        return {
          sessionId: `token:${resolved.tokenId}`,
          user: resolved.user,
        };
      }

      const result = await auth.api.getSession({ headers });
      if (!result) return null;
      const u = result.user as typeof result.user & {
        avatarColor?: string | null;
      };

      return {
        sessionId: result.session.id,
        user: {
          id: u.id,
          email: u.email,
          name: u.name,
          avatarColor: u.avatarColor ?? null,
          image: u.image ?? null,
          emailVerified: u.emailVerified,
          createdAt: new Date(u.createdAt).toISOString(),
          updatedAt: new Date(u.updatedAt).toISOString(),
        },
      };
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
