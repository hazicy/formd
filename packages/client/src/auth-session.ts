import type { User } from "@formd/shared";

export interface AuthSessionStorage {
  getToken(): PromiseLike<string | undefined> | string | undefined;
  setToken(token: string | undefined): PromiseLike<void> | void;
  getUser?(): PromiseLike<User | undefined> | User | undefined;
  setUser?(user: User | undefined): PromiseLike<void> | void;
}

export interface AuthSessionStoreOptions {
  getBaseUrl: () => string;
  storage: AuthSessionStorage;
  fetchImpl?: typeof fetch;
}

export interface AuthSessionSnapshot {
  token: string | undefined;
  user: User | undefined;
  authenticated: boolean;
}

export class AuthSessionStore {
  private token: string | undefined;
  private user: User | undefined;
  private pendingFetch: Promise<User | undefined> | undefined;
  private readonly listeners = new Set<(snapshot: AuthSessionSnapshot) => void>();
  private readonly getBaseUrl: () => string;
  private readonly storage: AuthSessionStorage;
  private readonly fetchImpl: typeof fetch;

  constructor(options: AuthSessionStoreOptions) {
    this.getBaseUrl = options.getBaseUrl;
    this.storage = options.storage;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  getToken(): string | undefined {
    return this.token;
  }

  getUser(): User | undefined {
    return this.user;
  }

  isAuthenticated(): boolean {
    return Boolean(this.token);
  }

  snapshot(): AuthSessionSnapshot {
    return {
      token: this.token,
      user: this.user,
      authenticated: this.isAuthenticated(),
    };
  }

  subscribe(listener: (snapshot: AuthSessionSnapshot) => void): () => void {
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit() {
    const snap = this.snapshot();
    for (const listener of this.listeners) listener(snap);
  }

  /**
   * Restores cached token & user from storage.
   * - If a cached user exists, returns immediately and refreshes in background (SWR).
   * - If a token exists without a cached user, awaits the initial session fetch so
   *   callers never observe a half-hydrated authenticated state.
   */
  async init(): Promise<void> {
    this.token = await this.storage.getToken();
    this.user = this.token ? await this.storage.getUser?.() : undefined;

    if (this.token) {
      const refresh = this.fetchSessionUser().then((user) => {
        if (user) this.emit();
      });

      if (!this.user) {
        await refresh;
      }
    }
  }

  async setToken(token: string): Promise<User | undefined> {
    this.token = token;
    await this.storage.setToken(token);
    const user = await this.fetchSessionUser();
    this.emit();

    return user;
  }

  async fetchSessionUser(): Promise<User | undefined> {
    if (!this.token) {
      this.user = undefined;

      return undefined;
    }

    if (this.pendingFetch) return this.pendingFetch;

    const run = (async () => {
      try {
        const baseUrl = this.getBaseUrl().replace(/\/$/, "");
        const res = await this.fetchImpl(`${baseUrl}/api/auth/get-session`, {
          headers: { Authorization: `Bearer ${this.token}` },
        });

        if (res.status === 401) {
          await this.signOut();

          return undefined;
        }

        if (!res.ok) return this.user;
        const data = (await res.json()) as { user?: User } | null;

        if (!data?.user) {
          await this.signOut();

          return undefined;
        }

        this.user = data.user;
        await this.storage.setUser?.(data.user);

        return this.user;
      } catch {
        // Keep cached user when offline or server is unreachable.
        return this.user;
      }
    })();

    this.pendingFetch = run;
    void run.finally(() => {
      if (this.pendingFetch === run) this.pendingFetch = undefined;
    });

    return run;
  }

  async signOut(): Promise<void> {
    if (!this.token && !this.user) return;
    this.token = undefined;
    this.user = undefined;
    await this.storage.setToken(undefined);
    await this.storage.setUser?.(undefined);
    this.emit();
  }

  async handleUnauthorized(): Promise<void> {
    await this.signOut();
  }
}
