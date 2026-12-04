import {
  createHash,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import {
  isValidUsername,
  MAX_DISPLAY_NAME_LENGTH,
  normalizeUsername,
  PRESENCE_COLORS,
  type AuthResponse,
  type User,
} from '@formd/shared';
import type { AppStore } from './storage/index.js';

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_PRUNE_INTERVAL_MS = 60 * 60 * 1000;
const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 128;

export class AuthError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 401 | 409 = 401,
  ) {
    super(message);
  }
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  const derived = scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function defaultAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return PRESENCE_COLORS[hash % PRESENCE_COLORS.length];
}

function isValidHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

export function createAuthService(store: AppStore) {
  const pruneTimer = setInterval(() => {
    void store
      .pruneExpiredSessions(new Date().toISOString())
      .catch((error) => console.error('Formd: 清理过期会话失败', error));
  }, SESSION_PRUNE_INTERVAL_MS);
  pruneTimer.unref();

  async function issueSession(user: User): Promise<AuthResponse> {
    const token = generateSessionToken();
    const now = Date.now();
    await store.createSession({
      id: randomUUID(),
      userId: user.id,
      tokenHash: hashSessionToken(token),
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + SESSION_TTL_MS).toISOString(),
    });
    return { token, user };
  }

  return {
    async register(input: {
      username: string;
      password: string;
      displayName?: string;
      avatarColor?: string;
    }): Promise<AuthResponse> {
      const username = normalizeUsername(input.username);
      if (!isValidUsername(username)) {
        throw new AuthError(
          '用户名需为 2-32 位小写字母、数字、点、下划线或短横线',
          400,
        );
      }
      if (
        input.password.length < MIN_PASSWORD_LENGTH ||
        input.password.length > MAX_PASSWORD_LENGTH
      ) {
        throw new AuthError(
          `密码长度需在 ${MIN_PASSWORD_LENGTH}-${MAX_PASSWORD_LENGTH} 位之间`,
          400,
        );
      }
      const displayName = (input.displayName?.trim() || username).slice(
        0,
        MAX_DISPLAY_NAME_LENGTH,
      );
      const avatarColor =
        input.avatarColor && isValidHexColor(input.avatarColor)
          ? input.avatarColor
          : defaultAvatarColor(username);
      const now = new Date().toISOString();
      const user = await store.createUser({
        id: randomUUID(),
        username,
        displayName,
        avatarColor,
        passwordHash: hashPassword(input.password),
        createdAt: now,
        updatedAt: now,
      });
      return issueSession(user);
    },

    async login(input: {
      username: string;
      password: string;
    }): Promise<AuthResponse> {
      const username = normalizeUsername(input.username);
      const stored = await store.findUserByUsername(username);
      if (!stored || !verifyPassword(input.password, stored.passwordHash)) {
        throw new AuthError('用户名或密码错误', 401);
      }
      const { passwordHash: _, ...user } = stored;
      return issueSession(user);
    },

    async authenticate(
      token: string,
    ): Promise<{ sessionId: string; user: User } | null> {
      if (!token) return null;
      const found = await store.findSessionByTokenHash(hashSessionToken(token));
      if (!found) return null;
      if (Date.parse(found.session.expiresAt) <= Date.now()) {
        await store.deleteSession(found.session.id);
        return null;
      }
      return { sessionId: found.session.id, user: found.user };
    },

    async logout(sessionId: string): Promise<void> {
      await store.deleteSession(sessionId);
    },

    async updateProfile(
      userId: string,
      changes: { displayName?: string; avatarColor?: string },
    ): Promise<User> {
      const update: Partial<Pick<User, 'displayName' | 'avatarColor'>> = {};
      if (changes.displayName !== undefined) {
        const trimmed = changes.displayName.trim();
        if (!trimmed || trimmed.length > MAX_DISPLAY_NAME_LENGTH) {
          throw new AuthError('显示名称无效', 400);
        }
        update.displayName = trimmed;
      }
      if (changes.avatarColor !== undefined) {
        if (!isValidHexColor(changes.avatarColor)) {
          throw new AuthError('头像颜色格式无效', 400);
        }
        update.avatarColor = changes.avatarColor;
      }
      if (!Object.keys(update).length) {
        throw new AuthError('未提供可更新的字段', 400);
      }
      return store.updateUser(userId, update);
    },

    close() {
      clearInterval(pruneTimer);
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
