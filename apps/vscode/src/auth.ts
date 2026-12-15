import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import * as vscode from "vscode";
import type { User } from "@formd/shared";
import { getServerUrl, getWebUrl } from "./config";

const TOKEN_SECRET_KEY = "formd.authToken";
const USER_STATE_KEY = "formd.authUser";
const CALLBACK_TIMEOUT_MS = 2 * 60 * 1000;

export class VscodeAuthManager implements vscode.AuthenticationProvider, vscode.Disposable {
  private token: string | undefined;
  private user: User | undefined;
  private pendingSignIn: Promise<string | undefined> | undefined;
  private pendingUserFetch: Promise<User | undefined> | undefined;
  private readonly changes = new vscode.EventEmitter<boolean>();
  private readonly sessionChanges =
    new vscode.EventEmitter<vscode.AuthenticationProviderAuthenticationSessionsChangeEvent>();

  readonly onDidChangeAuth = this.changes.event;
  readonly onDidChangeSessions = this.sessionChanges.event;

  constructor(
    private readonly secrets: vscode.SecretStorage,
    private readonly state?: vscode.Memento,
  ) {}

  async init(): Promise<void> {
    this.token = await this.secrets.get(TOKEN_SECRET_KEY);
    this.user = this.token ? this.state?.get<User>(USER_STATE_KEY) : undefined;
    this.syncContext();

    if (this.token) {
      const refresh = this.fetchSessionUser().then((user) => {
        if (!user) return;
        this.changes.fire(true);
        const session = this.buildSession();

        if (session) {
          this.sessionChanges.fire({ added: [], removed: [], changed: [session] });
        }
      });

      if (!this.user) {
        await refresh;
      }
    }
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

  isSigningIn(): boolean {
    return Boolean(this.pendingSignIn);
  }

  async fetchSessionUser(): Promise<User | undefined> {
    if (!this.token) {
      this.user = undefined;

      return undefined;
    }

    if (this.pendingUserFetch) return this.pendingUserFetch;

    const run = (async () => {
      try {
        const baseUrl = getServerUrl().replace(/\/$/, "");
        const res = await fetch(`${baseUrl}/api/auth/get-session`, {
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
        await this.state?.update(USER_STATE_KEY, data.user);

        return this.user;
      } catch {
        return this.user;
      }
    })();

    this.pendingUserFetch = run;
    void run.finally(() => {
      if (this.pendingUserFetch === run) {
        this.pendingUserFetch = undefined;
      }
    });

    return run;
  }

  private buildSession(): vscode.AuthenticationSession | undefined {
    if (!this.token) return undefined;

    return {
      id: "formd-default",
      accessToken: this.token,
      account: {
        id: this.user?.id ?? "formd-user",
        label: this.user?.name || this.user?.email || "Formd",
      },
      scopes: [],
    };
  }

  async getSessions(): Promise<vscode.AuthenticationSession[]> {
    const session = this.buildSession();

    return session ? [session] : [];
  }

  async createSession(): Promise<vscode.AuthenticationSession> {
    const token = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: vscode.l10n.t("Formd: Waiting for browser sign-in…"),
        cancellable: true,
      },
      (_progress, cancelToken) => this.signInWithBrowser(cancelToken),
    );
    const session = token ? this.buildSession() : undefined;
    if (!session) throw new Error(vscode.l10n.t("Sign-in cancelled."));

    return session;
  }

  async removeSession(): Promise<void> {
    await this.signOut();
  }

  async signOut(): Promise<void> {
    if (!this.token && !this.user) return;
    const removed = this.buildSession();
    this.token = undefined;
    this.user = undefined;
    await this.secrets.delete(TOKEN_SECRET_KEY);
    await this.state?.update(USER_STATE_KEY, undefined);
    this.syncContext();
    this.changes.fire(false);

    if (removed) {
      this.sessionChanges.fire({ added: [], removed: [removed], changed: [] });
    }
  }

  async handleUnauthorized(): Promise<void> {
    await this.signOut();
  }

  private syncContext(): void {
    void vscode.commands.executeCommand(
      "setContext",
      "formd.authenticated",
      this.isAuthenticated(),
    );
  }

  dispose(): void {
    this.changes.dispose();
    this.sessionChanges.dispose();
  }

  async signInWithBrowser(cancellation?: vscode.CancellationToken): Promise<string | undefined> {
    if (cancellation?.isCancellationRequested) return undefined;
    if (this.pendingSignIn) return this.pendingSignIn;
    const state = randomBytes(16).toString("hex");

    this.pendingSignIn = new Promise<string | undefined>((resolve, reject) => {
      let settled = false;
      let cancelSub: vscode.Disposable | undefined;

      const finish = (fn: () => void) => {
        if (settled) return;
        settled = true;
        this.pendingSignIn = undefined;
        clearTimeout(timer);
        cancelSub?.dispose();
        server.close();
        fn();
      };

      cancelSub = cancellation?.onCancellationRequested(() => finish(() => resolve(undefined)));

      const server = createServer((req, res) => {
        const url = new URL(req.url || "/", "http://127.0.0.1");

        if (url.pathname !== "/callback") {
          res.writeHead(404);
          res.end("Not found");

          return;
        }

        const returnedState = url.searchParams.get("state");
        const token = url.searchParams.get("token")?.trim();

        if (!token || returnedState !== state) {
          res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
          res.end("<h2>授权失败</h2><p>无效的登录回调参数，请重试。</p>");
          finish(() => reject(new Error(vscode.l10n.t("Invalid sign-in callback"))));

          return;
        }

        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(
          "<h2>已登录 Formd</h2><p>授权成功，请返回 VS Code 编辑器。</p><script>window.close()</script>",
        );
        this.token = token;
        void this.secrets
          .store(TOKEN_SECRET_KEY, token)
          .then(() => this.fetchSessionUser())
          .then(
            () => {
              this.syncContext();
              this.changes.fire(true);
              const added = this.buildSession();

              if (added) {
                this.sessionChanges.fire({ added: [added], removed: [], changed: [] });
              }

              finish(() => resolve(token));
            },
            (err) => finish(() => reject(err)),
          );
      });

      const timer = setTimeout(() => {
        finish(() =>
          reject(new Error(vscode.l10n.t("Browser sign-in timed out. Please try again."))),
        );
      }, CALLBACK_TIMEOUT_MS);

      server.listen(0, "127.0.0.1", () => {
        const { port } = server.address() as { port: number };
        const callbackUrl = `http://127.0.0.1:${port}/callback`;
        const webUrl = new URL(getWebUrl());
        webUrl.searchParams.set("vscode_callback", callbackUrl);
        webUrl.searchParams.set("state", state);
        void vscode.env.openExternal(vscode.Uri.parse(webUrl.toString()));
      });

      server.on("error", (err) => finish(() => reject(err)));
    });

    return this.pendingSignIn;
  }
}
