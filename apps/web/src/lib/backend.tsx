/* oxlint-disable react/only-export-components */
import { normalizeServerUrl } from "@formd/shared";
import { createAuthClient } from "better-auth/react";
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from "react";

export const DEFAULT_BACKEND_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:3001"
).replace(/\/+$/, "");

export const BACKEND_STORAGE_KEY = "formd.backend-url";

export function formatBackendHost(raw: string): string {
  try {
    return new URL(raw).host;
  } catch {
    return raw;
  }
}

function readStoredBackendUrl(): string {
  try {
    const saved = window.localStorage.getItem(BACKEND_STORAGE_KEY);
    if (saved) return normalizeServerUrl(saved);
  } catch {
    // Ignore storage read errors or malformed values and fall back to default.
  }

  return DEFAULT_BACKEND_URL;
}

function createWebAuthClient(baseURL: string) {
  return createAuthClient({
    baseURL,
    fetchOptions: {
      credentials: "include",
    },
  });
}

export type WebAuthClient = ReturnType<typeof createWebAuthClient>;

interface BackendContextValue {
  url: string;
  defaultUrl: string;
  isCustom: boolean;
  authClient: WebAuthClient;
  save: (next: string) => void;
  reset: () => void;
}

const BackendContext = createContext<BackendContextValue | null>(null);

export function BackendProvider({ children }: { children: ReactNode }) {
  const [url, setUrl] = useState<string>(readStoredBackendUrl);

  const save = useCallback((next: string) => {
    const normalized = normalizeServerUrl(next);

    try {
      if (normalized === DEFAULT_BACKEND_URL) {
        window.localStorage.removeItem(BACKEND_STORAGE_KEY);
      } else {
        window.localStorage.setItem(BACKEND_STORAGE_KEY, normalized);
      }
    } catch {
      // Ignore storage write errors in restricted environments.
    }

    setUrl(normalized);
  }, []);

  const reset = useCallback(() => {
    try {
      window.localStorage.removeItem(BACKEND_STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }

    setUrl(DEFAULT_BACKEND_URL);
  }, []);

  const authClient = useMemo(() => createWebAuthClient(url), [url]);

  const value = useMemo<BackendContextValue>(
    () => ({
      url,
      defaultUrl: DEFAULT_BACKEND_URL,
      isCustom: url !== DEFAULT_BACKEND_URL,
      authClient,
      save,
      reset,
    }),
    [url, authClient, save, reset],
  );

  return <BackendContext.Provider value={value}>{children}</BackendContext.Provider>;
}

export function useBackend(): BackendContextValue {
  const ctx = useContext(BackendContext);

  if (!ctx) {
    throw new Error("useBackend must be used within BackendProvider");
  }

  return ctx;
}
