import { getRequestListener } from '@hono/node-server';
import { createServer } from 'node:http';
import { createAuthService } from './auth.js';
import { createCollaboration } from './collaboration/index.js';
import { createDocumentService } from './documents.js';
import { createHttpApp } from './http.js';
import type { AppStore } from './storage/index.js';
import type { DocumentSync } from './sync.js';

export async function createFormdServer(
  store: AppStore,
  allowedOrigins = ['http://localhost:5173'],
  sync?: DocumentSync,
) {
  const auth = createAuthService(store, { trustedOrigins: allowedOrigins });
  const collaboration = createCollaboration();
  const documents = await createDocumentService(
    store,
    collaboration,
    sync,
  ).catch(async (error) => {
    await collaboration.close();
    throw error;
  });
  const app = createHttpApp(documents, store, auth, allowedOrigins);
  const server = createServer(getRequestListener(app.fetch));
  collaboration.bind(
    server,
    documents.getYDoc,
    allowedOrigins,
    documents.confirmPersistence,
    async (headers) => Boolean(await auth.getSession(headers)),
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
