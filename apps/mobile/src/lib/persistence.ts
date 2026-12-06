import AsyncStorage from "@react-native-async-storage/async-storage";
import type { DocumentPersistence } from "@formd/client";

const KEY_PREFIX = "formd.yjs.";

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;

  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }

  return btoa(binary);
}

function base64ToBytes(encoded: string): Uint8Array {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes;
}

export function createAsyncStoragePersistence(): DocumentPersistence {
  return {
    async load(documentId) {
      const raw = await AsyncStorage.getItem(KEY_PREFIX + documentId);
      if (!raw) return null;

      return base64ToBytes(raw);
    },

    async save(documentId, state) {
      await AsyncStorage.setItem(KEY_PREFIX + documentId, bytesToBase64(state));
    },

    async delete(documentId) {
      await AsyncStorage.removeItem(KEY_PREFIX + documentId);
    },
  };
}
