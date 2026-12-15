import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { WebSocket } from "ws";
import * as Y from "yjs";
import { fromByteArray } from "base64-js";
import { createFormdServer } from "../src/server";
import { createMemoryStore } from "./memory-store";

async function signUp(
  baseUrl: string,
  email: string,
  name: string,
): Promise<{ token: string; userId: string }> {
  const res = await fetch(`${baseUrl}/api/auth/sign-up/email`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost:5173",
    },
    body: JSON.stringify({ email, password: "password1234", name }),
  });
  assert.equal(res.status, 200);
  const data = (await res.json()) as { token: string; user: { id: string } };

  return { token: data.token, userId: data.user.id };
}

function nextMessage(ws: WebSocket): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const onMessage = (raw: WebSocket.RawData) => {
      cleanup();
      resolve(JSON.parse(raw.toString()) as Record<string, unknown>);
    };

    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };

    const cleanup = () => {
      ws.off("message", onMessage);
      ws.off("error", onError);
    };

    ws.on("message", onMessage);
    ws.on("error", onError);
  });
}

test("collaborator roles, read-only WS enforcement, and public share links", async () => {
  const store = createMemoryStore();
  const { server, close } = await createFormdServer(store, ["http://localhost:5173"]);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsBase = `ws://127.0.0.1:${port}`;

  try {
    const alice = await signUp(baseUrl, "alice@example.com", "Alice");
    const bob = await signUp(baseUrl, "bob@example.com", "Bob");
    const headersAlice = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${alice.token}`,
    };
    const headersBob = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${bob.token}`,
    };

    // Alice creates a document
    const createRes = await fetch(`${baseUrl}/api/documents`, {
      method: "POST",
      headers: headersAlice,
      body: JSON.stringify({ title: "Shared Spec", content: "Hello" }),
    });
    assert.equal(createRes.status, 201);
    const doc = (await createRes.json()) as { id: string; role: string };
    assert.equal(doc.role, "owner");

    // Bob cannot read it before being shared
    const bobReadBefore = await fetch(`${baseUrl}/api/documents/${doc.id}`, {
      headers: headersBob,
    });
    assert.equal(bobReadBefore.status, 403);

    // Alice invites Bob as viewer
    const addRes = await fetch(`${baseUrl}/api/documents/${doc.id}/members`, {
      method: "POST",
      headers: headersAlice,
      body: JSON.stringify({ email: "bob@example.com", role: "viewer" }),
    });
    assert.equal(addRes.status, 201);

    // Bob sees it in shared scope and can read, but cannot rename
    const bobShared = (await (
      await fetch(`${baseUrl}/api/documents?scope=shared`, { headers: headersBob })
    ).json()) as Array<{ id: string; role: string }>;
    assert.equal(bobShared.length, 1);
    assert.equal(bobShared[0].role, "viewer");

    const bobRenameAsViewer = await fetch(`${baseUrl}/api/documents/${doc.id}`, {
      method: "PATCH",
      headers: headersBob,
      body: JSON.stringify({ title: "Nope" }),
    });
    assert.equal(bobRenameAsViewer.status, 403);

    // Bob connects via WS as viewer: receives role="viewer", update is rejected
    const wsBob = new WebSocket(`${wsBase}/sync/${doc.id}?token=${encodeURIComponent(bob.token)}`);
    const syncMsg = await nextMessage(wsBob);
    assert.equal(syncMsg.type, "sync");
    assert.equal(syncMsg.role, "viewer");

    const localDoc = new Y.Doc();
    localDoc.getText("content").insert(0, "Tampered");
    wsBob.send(
      JSON.stringify({
        type: "update",
        sequence: 1,
        data: fromByteArray(Y.encodeStateAsUpdate(localDoc)),
      }),
    );
    const errMsg = await nextMessage(wsBob);
    assert.equal(errMsg.type, "error");
    assert.equal(errMsg.code, "READ_ONLY");
    wsBob.close();
    localDoc.destroy();

    // Content remains untouched
    const contentAfter = (await (
      await fetch(`${baseUrl}/api/documents/${doc.id}`, { headers: headersAlice })
    ).json()) as { content: string };
    assert.equal(contentAfter.content, "Hello");

    // Alice upgrades Bob to editor -> Bob can rename title, still cannot delete
    const upgradeRes = await fetch(`${baseUrl}/api/documents/${doc.id}/members/${bob.userId}`, {
      method: "PATCH",
      headers: headersAlice,
      body: JSON.stringify({ role: "editor" }),
    });
    assert.equal(upgradeRes.status, 200);

    const bobRenameAsEditor = await fetch(`${baseUrl}/api/documents/${doc.id}`, {
      method: "PATCH",
      headers: headersBob,
      body: JSON.stringify({ title: "Updated By Bob" }),
    });
    assert.equal(bobRenameAsEditor.status, 200);

    const bobDelete = await fetch(`${baseUrl}/api/documents/${doc.id}`, {
      method: "DELETE",
      headers: headersBob,
    });
    assert.equal(bobDelete.status, 403);

    // Public read-only share link
    const linkRes = await fetch(`${baseUrl}/api/documents/${doc.id}/public-share`, {
      method: "PUT",
      headers: headersAlice,
      body: JSON.stringify({ access: "viewer" }),
    });
    assert.equal(linkRes.status, 200);
    const link = (await linkRes.json()) as { access: string; token: string };
    assert.equal(link.access, "viewer");
    assert.ok(link.token);

    // Anonymous user can read via /api/shared/:token and connect via WS
    const publicRes = await fetch(`${baseUrl}/api/shared/${link.token}`);
    assert.equal(publicRes.status, 200);
    const publicDoc = (await publicRes.json()) as { id: string; title: string; content: string };
    assert.equal(publicDoc.title, "Updated By Bob");
    assert.equal(publicDoc.content, "Hello");

    const wsAnon = new WebSocket(
      `${wsBase}/sync/${doc.id}?shareToken=${encodeURIComponent(link.token)}`,
    );
    const anonSync = await nextMessage(wsAnon);
    assert.equal(anonSync.type, "sync");
    assert.equal(anonSync.role, "viewer");

    // Revoking the share link closes the anonymous WS and invalidates the token
    const closedPromise = new Promise<void>((resolve) => wsAnon.once("close", () => resolve()));
    const revokeRes = await fetch(`${baseUrl}/api/documents/${doc.id}/public-share`, {
      method: "PUT",
      headers: headersAlice,
      body: JSON.stringify({ access: "off" }),
    });
    assert.equal(revokeRes.status, 200);
    await closedPromise;

    const afterRevoke = await fetch(`${baseUrl}/api/shared/${link.token}`);
    assert.equal(afterRevoke.status, 404);
  } finally {
    await close();
  }
});
