import * as Y from "yjs";
import { fromByteArray, toByteArray } from "base64-js";
import {
  DocumentComments,
  isDocumentRole,
  validPresenceUser,
  validRelativeSelection,
  type DocumentRole,
  type ExcerptReplaced,
  type PresenceUser,
  type PresenceMember,
  type RelativeSelection,
} from "@formd/shared";

import { createBackoff } from "./backoff";
import type { DocumentPersistence } from "./persistence";

export type ConnectionStatus = "connecting" | "connected" | "offline" | "deleted" | "error";

export type PersistenceStatus = "saving" | "saved" | "failed";

export interface DocumentSessionOptions {
  baseUrl: string;
  getToken?: () => string | undefined;
  shareToken?: string;
  persistence?: DocumentPersistence;
}

const REMOTE_ORIGIN = Symbol("remote");
const LOCAL_CACHE_ORIGIN = Symbol("localCache");

export class DocumentSession {
  readonly doc = new Y.Doc();
  readonly text = this.doc.getText("content");
  readonly comments = new DocumentComments(
    this.doc,
    () => this.user.name,
    () => this.user.id,
  );

  members: readonly PresenceMember[] = [];
  connectionId = "";
  user: PresenceUser;
  private selection: RelativeSelection | null = null;
  private excerptListeners = new Set<(event: ExcerptReplaced) => void>();
  private presenceListeners = new Set<() => void>();
  status: ConnectionStatus = "connecting";
  role: DocumentRole | null = null;
  private listeners = new Set<() => void>();
  private socket?: WebSocket;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private saveTimer?: ReturnType<typeof setTimeout>;
  private updateTimer?: ReturnType<typeof setTimeout>;
  private pendingUpdates: Uint8Array[] = [];
  private dirtyCache = false;
  private disposed = false;
  private sequence = 0;
  persistenceStatus: PersistenceStatus = "saving";
  private readonly backoff = createBackoff({ initialMs: 500, maxMs: 10_000 });
  private readonly options: DocumentSessionOptions;
  readonly id: string;

  constructor(id: string, user: PresenceUser, options: DocumentSessionOptions) {
    if (!validPresenceUser(user)) throw new Error("Invalid presence profile");
    this.user = { ...user, name: user.name.trim() };
    this.id = id;
    this.options = options;
    this.doc.on("update", (update: Uint8Array, origin: unknown) => {
      if (origin !== REMOTE_ORIGIN) {
        if (this.role === "viewer") return;
        this.persistenceStatus = "saving";
        if (this.isConnected) this.queueUpdate(update);
      }

      if (origin !== LOCAL_CACHE_ORIGIN) {
        this.scheduleCacheSave();
      }

      this.emit();
    });

    if (this.options.persistence) {
      void this.hydrateFromCache().finally(() => this.open());
    } else {
      this.open();
    }
  }

  private get isConnected(): boolean {
    return this.status === "connected" && this.socket?.readyState === 1;
  }

  private async hydrateFromCache() {
    const persistence = this.options.persistence;
    if (!persistence) return;

    try {
      const cached = await persistence.load(this.id);

      if (cached && cached.byteLength > 0 && !this.disposed) {
        Y.applyUpdate(this.doc, cached, LOCAL_CACHE_ORIGIN);
      }
    } catch {
      /* ignore local cache read failures */
    }
  }

  private scheduleCacheSave() {
    if (!this.options.persistence || this.disposed) return;
    this.dirtyCache = true;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flushCacheSave(), 300);
  }

  private queueUpdate(update: Uint8Array) {
    this.pendingUpdates.push(update);

    if (this.updateTimer) return;

    this.updateTimer = setTimeout(() => this.flushPendingUpdates(), 30);
  }

  private flushPendingUpdates() {
    clearTimeout(this.updateTimer);

    this.updateTimer = undefined;

    if (!this.pendingUpdates.length) return;

    const updates = this.pendingUpdates;
    this.pendingUpdates = [];

    if (!this.isConnected || !this.socket) return;

    const merged = updates.length === 1 ? updates[0] : Y.mergeUpdates(updates);
    this.sendUpdate(this.socket, merged);
  }

  private flushCacheSave() {
    const persistence = this.options.persistence;
    if (!persistence || !this.dirtyCache) return;
    this.dirtyCache = false;
    clearTimeout(this.saveTimer);
    const snapshot = Y.encodeStateAsUpdate(this.doc);
    void persistence.save(this.id, snapshot).catch(() => {});
  }

  get isReadOnly(): boolean {
    return this.role === "viewer";
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  }

  subscribePresence(listener: () => void): () => void {
    this.presenceListeners.add(listener);

    return () => {
      this.presenceListeners.delete(listener);
    };
  }

  subscribeExcerptReplaced(listener: (event: ExcerptReplaced) => void) {
    this.excerptListeners.add(listener);

    return () => {
      this.excerptListeners.delete(listener);
    };
  }

  private emitPresence() {
    for (const listener of this.presenceListeners) listener();
  }

  isRemoteOrigin(origin: unknown) {
    return origin === REMOTE_ORIGIN;
  }

  setUser(user: PresenceUser) {
    if (!validPresenceUser(user)) throw new Error("Invalid presence profile");
    this.user = { ...user, name: user.name.trim() };
    this.sendPresence();
  }

  setSelection(selection: RelativeSelection | null) {
    if (!validRelativeSelection(selection)) return;
    if (this.selection?.anchor === selection?.anchor && this.selection?.head === selection?.head)
      return;
    this.selection = selection;
    this.sendPresence();
  }

  private sendUpdate(socket: WebSocket, update: Uint8Array) {
    this.persistenceStatus = "saving";
    socket.send(
      JSON.stringify({
        type: "update",
        sequence: ++this.sequence,
        data: fromByteArray(update),
      }),
    );
  }

  retryPersistence() {
    if (this.isConnected && this.socket) {
      this.sendUpdate(this.socket, Y.encodeStateAsUpdate(this.doc));
      this.emit();
    }
  }

  private sendPresence() {
    if (this.isConnected && this.socket)
      this.socket.send(
        JSON.stringify({
          type: "presence",
          user: this.user,
          selection: this.selection,
        }),
      );
  }

  private clearPresence() {
    this.members = [];
    this.connectionId = "";
    this.emitPresence();
  }

  private emit() {
    for (const listener of this.listeners) listener();
  }

  private setStatus(status: ConnectionStatus) {
    this.status = status;
    this.emit();
  }

  private open() {
    if (this.disposed) return;
    this.setStatus("connecting");
    const token = this.options.getToken?.();
    const query = new URLSearchParams();
    if (token) query.set("token", token);
    if (this.options.shareToken) query.set("shareToken", this.options.shareToken);
    const suffix = query.toString() ? `?${query}` : "";
    const socket = new WebSocket(
      this.options.baseUrl.replace(/^http/, "ws") + `/sync/${encodeURIComponent(this.id)}${suffix}`,
    );
    this.socket = socket;

    socket.onmessage = (event) => {
      try {
        const message = JSON.parse(String(event.data));

        if (message.type === "saved" || message.type === "saveFailed") {
          if (message.sequence === this.sequence && this.pendingUpdates.length === 0) {
            this.persistenceStatus = message.type === "saved" ? "saved" : "failed";
            this.emit();
          }

          return;
        }

        if (message.type === "deleted") {
          this.dirtyCache = false;
          clearTimeout(this.saveTimer);
          void this.options.persistence?.delete?.(this.id)?.catch(() => {});
          this.clearPresence();
          this.setStatus("deleted");
          socket.close();

          return;
        }

        if (message.type === "error") {
          this.clearPresence();
          this.setStatus("error");
          socket.close();

          return;
        }

        if (message.type === "excerpt.replaced") {
          const { id, memberId } = message;
          const range: unknown = message.range;
          if (
            typeof id === "string" &&
            typeof memberId === "string" &&
            range &&
            validRelativeSelection(range)
          )
            for (const listener of this.excerptListeners) listener({ id, memberId, range });

          return;
        }

        if (message.type === "presence") {
          if (Array.isArray(message.members)) {
            this.members = message.members.filter(
              (member: PresenceMember) =>
                typeof member?.id === "string" &&
                validPresenceUser(member.user) &&
                validRelativeSelection(member.selection),
            );
            this.emitPresence();
          }

          return;
        }

        if (message.type === "sync" || message.type === "update") {
          const remoteUpdate = toByteArray(message.data);
          Y.applyUpdate(this.doc, remoteUpdate, REMOTE_ORIGIN);

          if (message.type === "sync") {
            if (!isDocumentRole(message.role)) {
              throw new Error("Invalid document role in sync message");
            }

            this.connectionId = typeof message.selfId === "string" ? message.selfId : "";
            this.role = message.role;

            if (this.role === "viewer") {
              this.persistenceStatus = "saved";
            } else {
              clearTimeout(this.updateTimer);
              this.updateTimer = undefined;
              this.pendingUpdates = [];
              const diff = Y.encodeStateAsUpdate(
                this.doc,
                Y.encodeStateVectorFromUpdate(remoteUpdate),
              );

              if (diff.byteLength > 2) {
                this.sendUpdate(socket, diff);
              } else {
                this.persistenceStatus = "saved";
              }
            }

            this.backoff.reset();
            this.setStatus("connected");
            this.sendPresence();
          }
        }
      } catch {
        this.setStatus("error");
        socket.close();
      }
    };

    socket.onerror = () => {
      this.clearPresence();
      if (this.status !== "deleted") this.setStatus("offline");
    };

    socket.onclose = () => {
      this.clearPresence();
      if (this.disposed || this.status === "deleted" || this.status === "error") return;
      this.setStatus("offline");
      this.reconnectTimer = setTimeout(() => this.open(), this.backoff.next());
    };
  }

  replace(next: string) {
    if (this.role === "viewer") return;
    const current = this.text.toString();
    if (current === next) return;
    let start = 0;
    while (start < current.length && start < next.length && current[start] === next[start]) start++;
    let end = 0;
    while (
      end < current.length - start &&
      end < next.length - start &&
      current[current.length - end - 1] === next[next.length - end - 1]
    )
      end++;
    this.doc.transact(() => {
      this.text.delete(start, current.length - start - end);
      this.text.insert(start, next.slice(start, next.length - end));
    });
  }

  /** Resets backoff and immediately reconnects if currently offline. */
  reconnect() {
    if (this.disposed || this.status === "deleted" || this.status === "error") return;
    if (this.socket && (this.socket.readyState === 0 || this.socket.readyState === 1)) return;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    this.backoff.reset();
    this.open();
  }

  destroy() {
    this.flushPendingUpdates();
    this.flushCacheSave();
    this.disposed = true;
    clearTimeout(this.reconnectTimer);
    clearTimeout(this.saveTimer);
    clearTimeout(this.updateTimer);
    this.socket?.close();
    this.clearPresence();
    this.presenceListeners.clear();
    this.excerptListeners.clear();
    this.listeners.clear();
    this.doc.destroy();
  }
}
