import type { DocumentPersistence } from "@formd/client";

const DB_NAME = "formd-offline";
const STORE_NAME = "documents";
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Failed to open IndexedDB"));
  });
}

export function createIndexedDbPersistence(): DocumentPersistence | undefined {
  if (typeof indexedDB === "undefined") return undefined;
  let dbPromise: Promise<IDBDatabase> | null = null;

  const getDb = () => {
    dbPromise ??= openDb();

    return dbPromise;
  };

  return {
    async load(documentId) {
      const db = await getDb();

      return new Promise<Uint8Array | null>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).get(documentId);

        req.onsuccess = () => {
          const value: unknown = req.result;
          resolve(value instanceof Uint8Array ? value : null);
        };

        req.onerror = () => reject(req.error ?? new Error("Failed to read IndexedDB"));
      });
    },

    async save(documentId, state) {
      const db = await getDb();

      return new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(state, documentId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("Failed to write IndexedDB"));
      });
    },

    async delete(documentId) {
      const db = await getDb();

      return new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(documentId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("Failed to delete from IndexedDB"));
      });
    },
  };
}
