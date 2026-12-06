import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { FormdApi } from "@formd/client";
import { createFormdServer } from "../src/server";
import { createMemoryStore } from "./memory-store";

async function listen(instance: Awaited<ReturnType<typeof createFormdServer>>) {
  return new Promise<number>((resolve) => {
    instance.server.listen(0, "127.0.0.1", () => {
      resolve((instance.server.address() as AddressInfo).port);
    });
  });
}

async function createAuthedClient(apiUrl: string, name: string) {
  const email = `${name.toLowerCase()}-${randomUUID().slice(0, 8)}@example.com`;
  const response = await fetch(`${apiUrl}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost:5173" },
    body: JSON.stringify({ email, password: "password123456", name }),
  });
  assert.equal(response.status, 200);
  const token = response.headers.get("set-auth-token");
  assert.ok(token);

  return new FormdApi(apiUrl, { token });
}

test("full-text search ranks title matches, searches CJK and live content, and enforces user isolation", async () => {
  const instance = await createFormdServer(createMemoryStore());
  const port = await listen(instance);
  const apiUrl = `http://127.0.0.1:${port}`;

  try {
    const alice = await createAuthedClient(apiUrl, "Alice");
    const bob = await createAuthedClient(apiUrl, "Bob");
    const folder = await alice.folders.create("Specs");

    const docBody = await alice.documents.create(
      "Weekly Notes",
      "Line 1\n讨论全文搜索架构与索引策略\nLine 3",
      folder.id,
    );
    const docTitle = await alice.documents.create("全文搜索设计", "Intro paragraph.");
    await bob.documents.create("Bob Secret", "全文搜索机密方案");

    const hits = await alice.documents.search({ q: "全文搜索" });
    assert.equal(hits.length, 2);
    assert.equal(hits[0].document.id, docTitle.id);
    assert.equal(hits[0].titleMatch, true);
    assert.equal(hits[1].document.id, docBody.id);
    assert.equal(hits[1].matches[0]?.line, 2);
    assert.match(hits[1].matches[0]?.text ?? "", /全文搜索架构/);

    const folderHits = await alice.documents.search({ q: "全文搜索", folderId: folder.id });
    assert.deepEqual(
      folderHits.map((hit) => hit.document.id),
      [docBody.id],
    );

    const bobHits = await bob.documents.search({ q: "全文搜索" });
    assert.equal(bobHits.length, 1);
    assert.equal(bobHits[0].document.title, "Bob Secret");
  } finally {
    await instance.close();
  }
});
