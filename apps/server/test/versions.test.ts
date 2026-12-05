import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { WebSocket } from "ws";
import * as Y from "yjs";
import { toByteArray } from "base64-js";
import { createFormdServer } from "../src/server.js";
import { createMemoryStore } from "./memory-store.js";

async function signUp(baseUrl: string, email: string, name: string) {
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

test("version history creation, viewer guard, and live Yjs restore", async () => {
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

    const createRes = await fetch(`${baseUrl}/api/documents`, {
      method: "POST",
      headers: headersAlice,
      body: JSON.stringify({ title: "Draft v1", content: "Original line 1\nOriginal line 2" }),
    });
    assert.equal(createRes.status, 201);
    const doc = (await createRes.json()) as { id: string };

    // Share with Bob as viewer
    await fetch(`${baseUrl}/api/documents/${doc.id}/members`, {
      method: "POST",
      headers: headersAlice,
      body: JSON.stringify({ email: "bob@example.com", role: "viewer" }),
    });

    // Alice saves manual version v1
    const v1Res = await fetch(`${baseUrl}/api/documents/${doc.id}/versions`, {
      method: "POST",
      headers: headersAlice,
      body: JSON.stringify({ label: "初稿" }),
    });
    assert.equal(v1Res.status, 201);
    const v1 = (await v1Res.json()) as { id: string; versionNumber: number; label: string };
    assert.equal(v1.versionNumber, 1);
    assert.equal(v1.label, "初稿");

    // Viewer can list & read version, cannot create or restore
    const bobList = await fetch(`${baseUrl}/api/documents/${doc.id}/versions`, {
      headers: headersBob,
    });
    assert.equal(bobList.status, 200);
    const bobDetail = await fetch(`${baseUrl}/api/documents/${doc.id}/versions/${v1.id}`, {
      headers: headersBob,
    });
    assert.equal(bobDetail.status, 200);
    const bobCreate = await fetch(`${baseUrl}/api/documents/${doc.id}/versions`, {
      method: "POST",
      headers: headersBob,
      body: JSON.stringify({ label: "Forbidden" }),
    });
    assert.equal(bobCreate.status, 403);
    const bobRestore = await fetch(`${baseUrl}/api/documents/${doc.id}/versions/${v1.id}/restore`, {
      method: "POST",
      headers: headersBob,
    });
    assert.equal(bobRestore.status, 403);

    // Connect a live WS client (Alice) and mutate the document
    const ydoc = new Y.Doc();
    const ws = new WebSocket(`${wsBase}/sync/${doc.id}?token=${encodeURIComponent(alice.token)}`);
    await new Promise<void>((resolve) => {
      ws.on("message", (raw) => {
        const msg = JSON.parse(raw.toString()) as { type: string; data?: string };
        if (msg.type === "sync" && msg.data) {
          Y.applyUpdate(ydoc, toByteArray(msg.data));
          resolve();
        } else if (msg.type === "update" && msg.data) {
          Y.applyUpdate(ydoc, toByteArray(msg.data));
        }
      });
    });

    // Rename & modify content via Yjs update
    await fetch(`${baseUrl}/api/documents/${doc.id}`, {
      method: "PATCH",
      headers: headersAlice,
      body: JSON.stringify({ title: "Draft v2" }),
    });
    const updateDoc = new Y.Doc();
    Y.applyUpdate(updateDoc, Y.encodeStateAsUpdate(ydoc));
    updateDoc.getText("content").delete(0, updateDoc.getText("content").length);
    updateDoc.getText("content").insert(0, "Completely overwritten");
    const updatePayload = Y.encodeStateAsUpdate(updateDoc, Y.encodeStateVector(ydoc));
    ws.send(
      JSON.stringify({
        type: "update",
        sequence: 1,
        data: Buffer.from(updatePayload).toString("base64"),
      }),
    );
    updateDoc.destroy();
    await new Promise((r) => setTimeout(r, 100));

    // Restore back to v1 and verify live WS client converges to v1 content
    const restoreRes = await fetch(`${baseUrl}/api/documents/${doc.id}/versions/${v1.id}/restore`, {
      method: "POST",
      headers: headersAlice,
    });
    assert.equal(restoreRes.status, 200);
    await new Promise((r) => setTimeout(r, 100));

    assert.equal(ydoc.getText("content").toString(), "Original line 1\nOriginal line 2");

    // Version list now includes v1, pre-restore snapshot, and post-restore snapshot
    const allVersions = (await (
      await fetch(`${baseUrl}/api/documents/${doc.id}/versions`, { headers: headersAlice })
    ).json()) as Array<{ versionNumber: number; source: string }>;
    assert.equal(allVersions.length, 3);
    assert.equal(allVersions[0].source, "restore");

    ws.close();
    ydoc.destroy();
  } finally {
    await close();
  }
});
