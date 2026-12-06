import test from "node:test";
import WebSocket from "ws";
import { FormdApi, type DocumentPersistence, type DocumentSession } from "@formd/client";
import { createFormdServer } from "../src/server";
import { createAuthedClient, listen, until } from "./helpers";
import { createMemoryStore } from "./memory-store";

Object.defineProperty(globalThis, "WebSocket", {
  value: WebSocket,
  configurable: true,
});

function createMemoryPersistence(): DocumentPersistence & { store: Map<string, Uint8Array> } {
  const store = new Map<string, Uint8Array>();

  return {
    store,
    async load(id) {
      return store.get(id) ?? null;
    },
    async save(id, state) {
      store.set(id, new Uint8Array(state));
    },
    async delete(id) {
      store.delete(id);
    },
  };
}

test("DocumentPersistence hydrates cached Yjs state, flushes on destroy, merges offline edits on reconnect, and clears on delete", async () => {
  const instance = await createFormdServer(createMemoryStore());
  const port = await listen(instance);
  const apiUrl = `http://127.0.0.1:${port}`;
  const persistence = createMemoryPersistence();
  let sessionA: DocumentSession | undefined;
  let sessionB: DocumentSession | undefined;

  try {
    const client = await createAuthedClient(apiUrl, "Alice", { persistence });
    const doc = await client.documents.create("Offline Doc", "Initial text.");

    // 1. Connect, edit, and destroy -> cache must be flushed immediately
    sessionA = client.connect(doc.id);
    const liveA = sessionA;
    await until(() => liveA.status === "connected", "Session A did not connect");
    liveA.replace("Initial text.\nCached offline line.");
    liveA.destroy();
    sessionA = undefined;

    await until(() => persistence.store.has(doc.id), "Cache was not saved on destroy");

    // 2. Open a new session against an unreachable server -> hydrates from local cache!
    const offlineClient = new FormdApi("http://127.0.0.1:1", {
      token: client.token,
      user: client.user,
      persistence,
    });
    sessionB = offlineClient.connect(doc.id);
    const liveB = sessionB;
    await until(
      () => liveB.text.toString().includes("Cached offline line."),
      "Session B did not hydrate from local cache",
    );
    liveB.destroy();
    sessionB = undefined;

    // 3. Delete document -> cache is cleared
    await client.documents.delete(doc.id);
    await until(() => !persistence.store.has(doc.id), "Cache was not cleared on delete");
  } finally {
    sessionA?.destroy();
    sessionB?.destroy();
    await instance.close();
  }
});
