import { getRequestListener } from '@hono/node-server';
import { createServer } from 'node:http';
import { createCollaboration } from './collaboration/index.js';
import { createHttpApp } from './http.js';
import { createDocumentService } from './documents.js';
import type { DocumentSync } from './sync.js';
import type { DocumentStore } from './storage/index.js';

export async function createFormdServer(
  store: DocumentStore,
  allowedOrigins = ['http://localhost:5173'],
  sync?: DocumentSync,
) {
  const collaboration = createCollaboration();
  const documents = await createDocumentService(
    store,
    collaboration,
    sync,
  ).catch(async (error) => {
    await collaboration.close();
    throw error;
  });
  const app = createHttpApp(documents, store, allowedOrigins);
  const server = createServer(getRequestListener(app.fetch));
  collaboration.bind(
    server,
    documents.getYDoc,
    allowedOrigins,
    documents.confirmPersistence,
  );

  async function shutdown() {
    try {
      const httpClosed = server.listening
        ? new Promise<void>((resolve, reject) =>
            server.close((error) => (error ? reject(error) : resolve())),
          )
        : Promise.resolve();
      await Promise.all([httpClosed, collaboration.close()]);
    } finally {
      await documents.close();
    }
  }

  let shutdownPromise: Promise<void> | undefined;
  const close = () => (shutdownPromise ??= shutdown());
  return { app, server, close };
}
