import { betterAuth } from "better-auth";
import { bearer } from "better-auth/plugins";
import type { User } from "@formd/shared";
import type { AppStore } from "./storage/index.js";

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
  const auth = betterAuth({
    database: store.authDatabase,
    ...(options.baseURL || process.env.BETTER_AUTH_URL
      ? { baseURL: options.baseURL || process.env.BETTER_AUTH_URL }
      : {}),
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
    plugins: [bearer()],
  });

  return {
    handler: (request: Request) => auth.handler(request),

    async getSession(headers: Headers): Promise<{ sessionId: string; user: User } | null> {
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
