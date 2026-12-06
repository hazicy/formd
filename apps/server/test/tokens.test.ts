import assert from "node:assert/strict";
import test from "node:test";
import { ApiError, FormdApi } from "@formd/client";
import { createFormdServer } from "../src/server";
import { createAuthedClient, listen } from "./helpers";
import { createMemoryStore } from "./memory-store";

test("agent API tokens authenticate HTTP requests, track usage, enforce isolation, and stop working once revoked", async () => {
  const instance = await createFormdServer(createMemoryStore());
  const port = await listen(instance);
  const apiUrl = `http://127.0.0.1:${port}`;

  try {
    const alice = await createAuthedClient(apiUrl, "Alice");
    const bob = await createAuthedClient(apiUrl, "Bob");

    const created = await alice.tokens.create("Claude Code");
    assert.ok(created.token.startsWith("fmd_"));
    assert.equal(created.tokenPrefix, created.token.slice(0, 12));

    const listed = await alice.tokens.list();
    assert.equal(listed.length, 1);
    assert.equal("token" in listed[0], false);

    // Agent authenticates using the fmd_ token directly
    const agentClient = new FormdApi(apiUrl, { token: created.token });
    const doc = await agentClient.documents.create("Agent Doc", "Hello from agent token");
    const docs = await agentClient.documents.list();
    assert.equal(docs.length, 1);
    assert.equal(docs[0].id, doc.id);

    // lastUsedAt is updated
    const afterUse = await alice.tokens.list();
    assert.ok(afterUse[0].lastUsedAt);

    // Bob cannot see or revoke Alice's token
    assert.equal((await bob.tokens.list()).length, 0);
    await assert.rejects(
      () => bob.tokens.revoke(created.id),
      (error: unknown) => error instanceof ApiError && error.status === 404,
    );

    // Alice revokes the token -> agent is immediately rejected with 401
    await alice.tokens.revoke(created.id);
    assert.equal((await alice.tokens.list()).length, 0);
    await assert.rejects(
      () => agentClient.documents.list(),
      (error: unknown) => error instanceof ApiError && error.status === 401,
    );
  } finally {
    await instance.close();
  }
});
