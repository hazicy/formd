import { createAuthClient } from 'better-auth/client';

export interface FormdAuthClientOptions {
  getToken?: () => string | undefined;
  onToken?: (token: string | undefined) => void;
}

export function createFormdAuthClient(
  baseUrl: string,
  options: FormdAuthClientOptions = {},
) {
  const normalizedBase = baseUrl.replace(/\/$/, '');
  const nonBrowserHeaders =
    typeof window === 'undefined'
      ? { Origin: new URL(normalizedBase).origin }
      : undefined;
  return createAuthClient({
    baseURL: normalizedBase,
    fetchOptions: {
      credentials: 'include',
      headers: nonBrowserHeaders,
      auth: options.getToken
        ? {
            type: 'Bearer',
            token: () => options.getToken?.() ?? '',
          }
        : undefined,
      onSuccess: (ctx) => {
        const authToken = ctx.response.headers.get('set-auth-token');
        if (authToken) options.onToken?.(authToken);
      },
    },
  });
}

export type FormdAuthClient = ReturnType<typeof createFormdAuthClient>;
