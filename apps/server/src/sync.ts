/**
 * Extension point for running several server instances against one database.
 *
 * The document service publishes every local Yjs change and deletion here and
 * applies whatever other instances publish. The default implementation is a
 * no-op for the current single-instance deployment. A Redis pub/sub (or
 * similar) implementation can replace it without touching HTTP or WebSocket
 * code.
 */
export interface DocumentSyncHandlers {
  onUpdate(id: string, update: Uint8Array): void;
  onDelete(id: string): void;
}

export interface DocumentSync {
  /** Called after a change made on this instance was applied locally. */
  publishUpdate(id: string, update: Uint8Array): void;
  publishDelete(id: string): void;
  /** Registers the callbacks for changes published by other instances. */
  subscribe(handlers: DocumentSyncHandlers): void;
  close(): Promise<void>;
}

export function createLocalSync(): DocumentSync {
  return {
    publishUpdate() {},
    publishDelete() {},
    subscribe() {},
    close: async () => {},
  };
}
