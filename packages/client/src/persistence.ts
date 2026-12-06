export interface DocumentPersistence {
  load(documentId: string): Promise<Uint8Array | null>;
  save(documentId: string, state: Uint8Array): Promise<void>;
  delete?(documentId: string): Promise<void>;
}
