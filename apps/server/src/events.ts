import type { WorkspaceEvent } from "@formd/shared";
import type { Hono } from "hono";
import type { AppMiddleware, AppVariables } from "./routes/shared";

const HEARTBEAT_MS = 25_000;
const encoder = new TextEncoder();

export interface WorkspaceEventHub {
  subscribe(userId: string, listener: (event: WorkspaceEvent) => void): () => void;
  emitToUser(userId: string, event: WorkspaceEvent): void;
  emitToUsers(userIds: Iterable<string>, event: WorkspaceEvent): void;
  registerCloser(close: () => void): () => void;
  close(): void;
}

export function createWorkspaceEvents(): WorkspaceEventHub {
  const listeners = new Map<string, Set<(event: WorkspaceEvent) => void>>();
  const closers = new Set<() => void>();

  return {
    subscribe(userId, listener) {
      let set = listeners.get(userId);

      if (!set) {
        set = new Set();
        listeners.set(userId, set);
      }

      set.add(listener);

      return () => {
        const current = listeners.get(userId);
        if (!current) return;
        current.delete(listener);
        if (!current.size) listeners.delete(userId);
      };
    },

    emitToUser(userId, event) {
      const set = listeners.get(userId);
      if (!set) return;
      for (const listener of set) listener(event);
    },

    emitToUsers(userIds, event) {
      const seen = new Set<string>();

      for (const userId of userIds) {
        if (seen.has(userId)) continue;
        seen.add(userId);
        this.emitToUser(userId, event);
      }
    },

    registerCloser(close) {
      closers.add(close);

      return () => {
        closers.delete(close);
      };
    },

    close() {
      for (const close of Array.from(closers)) close();
      closers.clear();
      listeners.clear();
    },
  };
}

export function registerEventRoutes(
  app: Hono<{ Variables: AppVariables }>,
  events: WorkspaceEventHub,
  requireAuth: AppMiddleware,
) {
  app.get("/api/events", requireAuth, (c) => {
    const userId = c.get("user").id;
    let cleanup: (() => void) | undefined;

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        let closed = false;

        const send = (chunk: string) => {
          if (closed) return;

          try {
            controller.enqueue(encoder.encode(chunk));
          } catch {
            close();
          }
        };

        const close = () => {
          if (closed) return;
          closed = true;
          clearInterval(heartbeat);
          unsubscribe();
          unregisterCloser();
          c.req.raw.signal.removeEventListener("abort", close);

          try {
            controller.close();
          } catch {
            // Stream already closed.
          }
        };

        const unsubscribe = events.subscribe(userId, (event) => {
          send(`data: ${JSON.stringify(event)}\n\n`);
        });
        const unregisterCloser = events.registerCloser(close);
        const heartbeat = setInterval(() => send(": ping\n\n"), HEARTBEAT_MS);
        heartbeat.unref?.();

        c.req.raw.signal.addEventListener("abort", close, { once: true });
        cleanup = close;
        send(": connected\n\n");
      },
      cancel() {
        cleanup?.();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  });
}
