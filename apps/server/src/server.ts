import { getRequestListener } from "@hono/node-server";
import { createServer } from "node:http";
import { createAuthService } from "./auth";
import { createCollaboration } from "./collaboration/index";
import { createDocumentService } from "./documents";
import { createWorkspaceEvents } from "./events";
import { createHttpApp } from "./http";
import type { AppStore } from "./storage/index";
import type { DocumentSync } from "./sync";

export async function createFormdServer(
  store: AppStore,
  allowedOrigins = ["http://localhost:5173"],
  sync?: DocumentSync,
) {
  const auth = createAuthService(store, { trustedOrigins: allowedOrigins });
  const collaboration = createCollaboration();
  const events = createWorkspaceEvents();
  const documents = await createDocumentService(store, collaboration, sync, {
    workspaceEvents: events,
  }).catch(async (error) => {
    events.close();
    await collaboration.close();
    throw error;
  });
  const app = createHttpApp(documents, store, auth, allowedOrigins, collaboration, events);
  const server = createServer(getRequestListener(app.fetch));
  collaboration.bind(
    server,
    documents.acquireYDoc,
    documents.releaseYDoc,
    allowedOrigins,
    documents.confirmPersistence,
    async (id, headers, shareToken) => {
      const session = await auth.getSession(headers);
      if (!session && !shareToken) return { status: 401 };
      if (!(await documents.has(id))) return { status: 404 };
      const role = await documents.resolveAccess(id, {
        userId: session?.user.id,
        shareToken,
      });
      if (!role) return { status: 403 };

      return {
        status: 200,
        role,
        userId: session?.user.id,
        shareToken: session ? undefined : shareToken,
      };
    },
  );

  async function shutdown() {
    try {
      events.close();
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
