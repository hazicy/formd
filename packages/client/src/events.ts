import type { WorkspaceEvent } from "@formd/shared";
import { createBackoff } from "./backoff";

export interface SubscribeEventsOptions {
  debounceMs?: number;
  onConnect?: (reconnected: boolean) => void;
  onDisconnect?: () => void;
}

export interface WorkspaceEventStreamConfig {
  baseUrl: string;
  getToken: () => string | undefined;
  credentials: RequestCredentials;
  onUnauthorized?: () => void;
}

const INITIAL_RETRY_MS = 1_000;
const MAX_RETRY_MS = 30_000;

export interface WorkspaceEventClient {
  subscribe(onEvent: (event: WorkspaceEvent) => void, options?: SubscribeEventsOptions): () => void;
  reconnect(): void;
}

export function createWorkspaceEventClient(
  config: WorkspaceEventStreamConfig,
): WorkspaceEventClient {
  type Subscriber = {
    dispatch: (event: WorkspaceEvent) => void;
    onConnect?: (reconnected: boolean) => void;
    onDisconnect?: () => void;
    clear: () => void;
  };

  const subscribers = new Set<Subscriber>();
  let stopStream: (() => void) | undefined;
  let connected = false;

  const ensureStream = () => {
    if (stopStream) return;
    stopStream = subscribeWorkspaceEvents(
      config,
      (event) => {
        for (const sub of subscribers) sub.dispatch(event);
      },
      {
        onConnect: (reconnected) => {
          connected = true;
          for (const sub of subscribers) sub.onConnect?.(reconnected);
        },
        onDisconnect: () => {
          connected = false;
          for (const sub of subscribers) sub.onDisconnect?.();
        },
      },
    );
  };

  return {
    reconnect() {
      if (connected || subscribers.size === 0) return;
      stopStream?.();
      stopStream = undefined;
      ensureStream();
    },
    subscribe(onEvent, options = {}) {
      let removed = false;
      let timer: ReturnType<typeof setTimeout> | undefined;

      const sub: Subscriber = {
        dispatch(event) {
          if (!options.debounceMs) {
            onEvent(event);

            return;
          }

          clearTimeout(timer);
          timer = setTimeout(() => {
            timer = undefined;
            if (!removed) onEvent(event);
          }, options.debounceMs);
        },
        onConnect: options.onConnect,
        onDisconnect: options.onDisconnect,
        clear() {
          clearTimeout(timer);
        },
      };

      subscribers.add(sub);
      ensureStream();

      if (connected && options.onConnect) {
        queueMicrotask(() => {
          if (!removed && connected) options.onConnect?.(false);
        });
      }

      return () => {
        if (removed) return;
        removed = true;
        sub.clear();
        subscribers.delete(sub);

        if (subscribers.size === 0) {
          stopStream?.();
          stopStream = undefined;
          connected = false;
        }
      };
    },
  };
}

export function subscribeWorkspaceEvents(
  config: WorkspaceEventStreamConfig,
  onEvent: (event: WorkspaceEvent) => void,
  options: SubscribeEventsOptions = {},
): () => void {
  let closed = false;
  let controller: AbortController | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  const backoff = createBackoff({ initialMs: INITIAL_RETRY_MS, maxMs: MAX_RETRY_MS });
  let hasConnectedOnce = false;

  const dispatch = (event: WorkspaceEvent) => {
    if (!options.debounceMs) {
      onEvent(event);

      return;
    }

    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = undefined;
      if (!closed) onEvent(event);
    }, options.debounceMs);
  };

  const scheduleReconnect = () => {
    if (closed) return;
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      void connect();
    }, backoff.next());
  };

  const connect = async () => {
    if (closed) return;
    controller = new AbortController();
    const token = config.getToken();

    try {
      const response = await fetch(`${config.baseUrl}/api/events`, {
        headers: {
          Accept: "text/event-stream",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: config.credentials,
        signal: controller.signal,
      });

      if (response.status === 401) {
        config.onUnauthorized?.();

        return;
      }

      if (!response.ok || !response.body) {
        options.onDisconnect?.();
        scheduleReconnect();

        return;
      }

      const reconnected = hasConnectedOnce;
      hasConnectedOnce = true;
      backoff.reset();
      options.onConnect?.(reconnected);

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (!closed) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload) continue;

          try {
            const event = JSON.parse(payload) as WorkspaceEvent;
            if (event && typeof event.type === "string") dispatch(event);
          } catch {
            // Ignore malformed event payloads.
          }
        }
      }

      if (!closed) {
        options.onDisconnect?.();
        scheduleReconnect();
      }
    } catch {
      if (!closed) {
        options.onDisconnect?.();
        scheduleReconnect();
      }
    }
  };

  void connect();

  return () => {
    closed = true;
    clearTimeout(retryTimer);
    clearTimeout(debounceTimer);
    controller?.abort();
  };
}
