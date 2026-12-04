import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { Button, Input } from '../../ui';
import { authClient } from './authClient';
import styles from './auth.module.css';

function isAllowedVscodeCallback(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (url.protocol === 'vscode:' || url.protocol === 'vscode-insiders:') {
      return true;
    }
    return (
      url.protocol === 'http:' &&
      (url.hostname === '127.0.0.1' || url.hostname === 'localhost')
    );
  } catch {
    return false;
  }
}

export function AuthGate({ children }: { children: ReactNode }) {
  const { data: session, isPending, refetch } = authClient.useSession();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [vscodeAuthorized, setVscodeAuthorized] = useState(false);

  const params = new URLSearchParams(window.location.search);
  const vscodeCallback = params.get('vscode_callback');
  const vscodeState = params.get('state') || '';
  const validCallback =
    vscodeCallback && isAllowedVscodeCallback(vscodeCallback)
      ? vscodeCallback
      : null;

  useEffect(() => {
    if (!session || !validCallback || vscodeAuthorized) return;
    const token = session.session?.token;
    if (!token) return;
    setVscodeAuthorized(true);
    const target = new URL(validCallback);
    target.searchParams.set('token', token);
    if (vscodeState) target.searchParams.set('state', vscodeState);
    window.location.href = target.toString();
  }, [session, validCallback, vscodeState, vscodeAuthorized]);

  if (isPending) {
    return (
      <div className={styles.page}>
        <div className={styles.card}>
          <div className={styles.header}>
            <h1>Formd</h1>
            <p>正在检查登录状态…</p>
          </div>
        </div>
      </div>
    );
  }

  if (session && validCallback) {
    return (
      <div className={styles.page}>
        <div className={styles.card}>
          <div className={styles.header}>
            <h1>已授权 VS Code</h1>
            <p>登录凭证已发送回 VS Code，你可以关闭此页面或返回编辑器。</p>
          </div>
        </div>
      </div>
    );
  }

  if (session) {
    return <>{children}</>;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'login') {
        const res = await authClient.signIn.email({
          email: email.trim(),
          password,
        });
        if (res.error) {
          setError(res.error.message || '登录失败，请检查邮箱和密码');
          return;
        }
      } else {
        const res = await authClient.signUp.email({
          email: email.trim(),
          password,
          name: name.trim() || email.trim().split('@')[0],
        });
        if (res.error) {
          setError(res.error.message || '注册失败，请检查输入信息');
          return;
        }
      }
      await refetch();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <div className={styles.header}>
          <h1>{mode === 'login' ? '登录 Formd' : '注册 Formd'}</h1>
          <p>
            {validCallback
              ? '登录后将自动授权给 VS Code 扩展'
              : mode === 'login'
                ? '使用邮箱和密码登录你的文档工作空间'
                : '创建账号以同步文档、收藏与置顶'}
          </p>
        </div>
        <form className={styles.form} onSubmit={(e) => void handleSubmit(e)}>
          {mode === 'register' && (
            <label className={styles.field}>
              <span>显示名称</span>
              <Input
                type="text"
                placeholder="你的名字"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
              />
            </label>
          )}
          <label className={styles.field}>
            <span>邮箱</span>
            <Input
              type="email"
              required
              placeholder="name@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
          </label>
          <label className={styles.field}>
            <span>密码</span>
            <Input
              type="password"
              required
              minLength={6}
              placeholder="至少 6 位密码"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={
                mode === 'login' ? 'current-password' : 'new-password'
              }
            />
          </label>
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
          <Button className={styles.submit} type="submit" disabled={busy}>
            {busy ? '请稍候…' : mode === 'login' ? '登录' : '注册并登录'}
          </Button>
        </form>
        <div className={styles.switch}>
          <span>{mode === 'login' ? '还没有账号？' : '已有账号？'}</span>
          <button
            type="button"
            className={styles.link}
            onClick={() => {
              setError('');
              setMode(mode === 'login' ? 'register' : 'login');
            }}
          >
            {mode === 'login' ? '立即注册' : '返回登录'}
          </button>
        </div>
      </div>
    </div>
  );
}
