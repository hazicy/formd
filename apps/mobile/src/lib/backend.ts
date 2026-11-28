import { createContext } from 'react';

export const defaultBackend =
  process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3001';
export const backendStorageKey = 'formd.backend-url';

export const BackendContext = createContext({
  url: defaultBackend,
  save: async (_url: string): Promise<void> => {},
});

export function normalizeBackend(value: string): string {
  const address = value.trim();
  if (!/^https?:\/\/[^/]+/i.test(address) || /[\s?#@\\]/.test(address)) {
    throw new Error(
      '请输入完整的 HTTP 或 HTTPS 地址，不含账号、查询参数或片段。',
    );
  }

  try {
    const url = new URL(address);
    if (!url.hostname) throw new Error();
    return url.href.replace(/\/+$/, '');
  } catch {
    throw new Error('服务器地址无效，请检查域名和端口。');
  }
}
