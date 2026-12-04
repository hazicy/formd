import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import * as Y from "yjs";
import { fromByteArray, toByteArray } from "base64-js";
import { handleExcerptMessage, isExcerptMessage, type ExcerptState } from "./excerpt.js";
import {
  MAX_CONTENT_LENGTH,
  validPresenceUser,
  validRelativeSelection,
  type PresenceMember,
} from "@formd/shared";

export function createCollaboration() {
  const peers = new Map<string, Set<WebSocket>>();
  const presence = new Map<WebSocket, PresenceMember>();
  const alive = new WeakMap<WebSocket, boolean>();
  function broadcastPresence(id: string) {
    const room = peers.get(id);
    if (!room) return;
    const message = JSON.stringify({
      type: "presence",
      members: [...room].flatMap((peer) => (presence.has(peer) ? [presence.get(peer)!] : [])),
    });
    for (const peer of room) if (peer.readyState === WebSocket.OPEN) peer.send(message);
  }
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 4 * 1024 * 1024,
  });
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (alive.get(ws) === false) {
        ws.terminate();
        continue;
      }
      alive.set(ws, false);
      ws.ping();
    }
  }, 15000);
  heartbeat.unref();
  function bind(
    server: Server,
    getYDoc: (id: string) => Y.Doc | undefined,
    allowedOrigins: string[],
    confirmPersistence: (id: string, connection: object, reply: (saved: boolean) => void) => void,
    authenticateRequest: (headers: Headers) => Promise<boolean>,
  ) {
    server.on("upgrade", (req, socket, head) => {
      const origin = req.headers.origin;
      const host = req.headers.host;
      const isSameOrigin =
        Boolean(host) && (origin === `http://${host}` || origin === `https://${host}`);
      if (origin && !isSameOrigin && !allowedOrigins.includes(origin)) {
        socket.destroy();
        return;
      }
      const url = new URL(req.url || "/", "http://localhost");
      const id = url.pathname.match(/^\/sync\/([a-zA-Z0-9_-]+)$/)?.[1];
      if (!id) {
        socket.destroy();
        return;
      }
      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (typeof value === "string") headers.set(key, value);
        else if (Array.isArray(value)) headers.set(key, value.join(", "));
      }
      const queryToken = url.searchParams.get("token")?.trim();
      if (queryToken && !headers.has("authorization")) {
        headers.set("authorization", `Bearer ${queryToken}`);
      }
      void authenticateRequest(headers)
        .then((ok) => {
          if (!ok) {
            socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
            socket.destroy();
            return;
          }
          wss.handleUpgrade(req, socket, head, (ws) => {
            const ydoc = getYDoc(id);
            if (!ydoc) {
              ws.send(JSON.stringify({ type: "deleted" }));
              ws.close();
              return;
            }
            const room = peers.get(id) || new Set<WebSocket>();
            peers.set(id, room);
            room.add(ws);
            const connectionId = randomUUID();
            alive.set(ws, true);
            ws.on("pong", () => alive.set(ws, true));
            ws.send(
              JSON.stringify({
                type: "sync",
                selfId: connectionId,
                data: fromByteArray(Y.encodeStateAsUpdate(ydoc)),
              }),
            );
            const excerpt: ExcerptState = {};
            ws.on("message", (raw) => {
              try {
                const message = JSON.parse(raw.toString());
                if (message.type === "presence") {
                  if (
                    raw.toString().length > 4096 ||
                    !validPresenceUser(message.user) ||
                    !validRelativeSelection(message.selection)
                  )
                    throw new Error("Invalid presence");
                  if (message.selection)
                    for (const value of [message.selection.anchor, message.selection.head])
                      Y.decodeRelativePosition(toByteArray(value));
                  presence.set(ws, {
                    id: connectionId,
                    user: { ...message.user, name: message.user.name.trim() },
                    selection: message.selection,
                  });
                  broadcastPresence(id);
                  return;
                }
                if (isExcerptMessage(message.type)) {
                  handleExcerptMessage(message, {
                    ydoc,
                    member: presence.get(ws),
                    state: excerpt,
                    broadcastPresence: () => broadcastPresence(id),
                    broadcast: (event) => {
                      for (const peer of room)
                        if (peer.readyState === WebSocket.OPEN) peer.send(event);
                    },
                    send: (payload) => ws.send(JSON.stringify(payload)),
                  });
                  return;
                }
                if (message.type !== "update" || typeof message.data !== "string")
                  throw new Error("Invalid update");
                // Validate on a temporary document before mutating the shared document.
                const update = toByteArray(message.data);
                const candidate = new Y.Doc();
                try {
                  Y.applyUpdate(candidate, Y.encodeStateAsUpdate(ydoc));
                  Y.applyUpdate(candidate, update);
                  if (candidate.getText("content").length > MAX_CONTENT_LENGTH)
                    throw new Error("Document too large");
                } finally {
                  candidate.destroy();
                }
                const { sequence } = message;
                if (sequence !== undefined && (!Number.isSafeInteger(sequence) || sequence < 1))
                  throw new Error("Invalid update sequence");
                Y.applyUpdate(ydoc, update, ws);
                if (sequence !== undefined) {
                  confirmPersistence(id, ws, (saved) => {
                    if (ws.readyState !== WebSocket.OPEN) return;
                    ws.send(
                      JSON.stringify({
                        type: saved ? "saved" : "saveFailed",
                        sequence,
                      }),
                    );
                  });
                }
              } catch {
                ws.send(JSON.stringify({ type: "error", message: "无效内容或文档过大" }));
                ws.close(1008);
              }
            });
            ws.on("error", () => ws.close());
            ws.on("close", () => {
              room.delete(ws);
              presence.delete(ws);
              broadcastPresence(id);
              if (!room.size) peers.delete(id);
            });
          });
        })
        .catch(() => socket.destroy());
    });
  }
  return {
    bind,
    onUpdate(id: string, update: Uint8Array, origin: unknown) {
      const message = JSON.stringify({
        type: "update",
        data: fromByteArray(update),
      });
      for (const peer of peers.get(id) || [])
        if (peer !== origin && peer.readyState === WebSocket.OPEN) peer.send(message);
    },
    onDelete(id: string) {
      for (const peer of peers.get(id) || []) {
        peer.send(JSON.stringify({ type: "deleted" }));
        peer.close();
      }
      peers.delete(id);
    },
    close() {
      clearInterval(heartbeat);
      for (const client of wss.clients) client.terminate();
      return new Promise<void>((resolve) => wss.close(() => resolve()));
    },
  };
}
