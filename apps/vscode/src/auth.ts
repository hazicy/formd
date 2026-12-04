import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import * as vscode from 'vscode';
import { getWebUrl } from './config.js';

const TOKEN_SECRET_KEY = 'formd.authToken';
const CALLBACK_TIMEOUT_MS = 2 * 60 * 1000;

export class VscodeAuthManager {
  private token: string | undefined;

  constructor(private readonly secrets: vscode.SecretStorage) {}

  async init(): Promise<void> {
    this.token = await this.secrets.get(TOKEN_SECRET_KEY);
  }

  getToken(): string | undefined {
    return this.token;
  }

  async signOut(): Promise<void> {
    this.token = undefined;
    await this.secrets.delete(TOKEN_SECRET_KEY);
  }

  async signInWithBrowser(): Promise<string> {
    const state = randomBytes(16).toString('hex');

    return new Promise<string>((resolve, reject) => {
      let settled = false;
      const finish = (fn: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        server.close();
        fn();
      };

      const server = createServer((req, res) => {
        const url = new URL(req.url || '/', 'http://127.0.0.1');
        if (url.pathname !== '/callback') {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const returnedState = url.searchParams.get('state');
        const token = url.searchParams.get('token')?.trim();
        if (!token || returnedState !== state) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end('<h2>授权失败</h2><p>无效的登录回调参数，请重试。</p>');
          finish(() => reject(new Error('无效的登录回调')));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          '<h2>已登录 Formd</h2><p>授权成功，请返回 VS Code 编辑器。</p><script>window.close()</script>',
        );
        this.token = token;
        void this.secrets.store(TOKEN_SECRET_KEY, token).then(
          () => finish(() => resolve(token)),
          (err) => finish(() => reject(err)),
        );
      });

      const timer = setTimeout(() => {
        finish(() => reject(new Error('浏览器登录超时，请重试')));
      }, CALLBACK_TIMEOUT_MS);

      server.listen(0, '127.0.0.1', () => {
        const { port } = server.address() as { port: number };
        const callbackUrl = `http://127.0.0.1:${port}/callback`;
        const webUrl = new URL(getWebUrl());
        webUrl.searchParams.set('vscode_callback', callbackUrl);
        webUrl.searchParams.set('state', state);
        void vscode.env.openExternal(vscode.Uri.parse(webUrl.toString()));
      });

      server.on('error', (err) => finish(() => reject(err)));
    });
  }
}
