import assert from "node:assert/strict";
import test from "node:test";
import type { WorkspaceEvent } from "@formd/shared";
import { createFormdServer } from "../src/server";
import { createAuthedClient, listen, until } from "./helpers";
import { createMemoryStore } from "./memory-store";

test("GET /api/events requires authentication", async () => {
  const instance = await createFormdServer(createMemoryStore());

  try {
    const port = await listen(instance);
    const response = await fetch(`http://127.0.0.1:${port}/api/events`);
    assert.equal(response.status, 401);
  } finally {
    await instance.close();
  }
});

test("workspace SSE pushes document and folder events only to affected users", async () => {
  const instance = await createFormdServer(createMemoryStore());

  try {
    const port = await listen(instance);
    const apiUrl = `http://127.0.0.1:${port}`;
    const alice = await createAuthedClient(apiUrl, "Alice");
    const bob = await createAuthedClient(apiUrl, "Bob");

    const aliceEvents: WorkspaceEvent[] = [];
    const bobEvents: WorkspaceEvent[] = [];
    let aliceConnected = false;
    let bobConnected = false;

    const stopAlice = alice.events.subscribe((event) => aliceEvents.push(event), {
      onConnect: () => {
        aliceConnected = true;
      },
    });
    const stopBob = bob.events.subscribe((event) => bobEvents.push(event), {
      onConnect: () => {
        bobConnected = true;
      },
    });

    try {
      await until(() => aliceConnected && bobConnected, "SSE clients should connect");

      await alice.documents.create("Hello SSE");
      await until(
        () => aliceEvents.some((e) => e.type === "documents"),
        "Alice should receive documents event",
      );
      assert.equal(bobEvents.length, 0);

      await alice.folders.create("Work");
      await until(
        () => aliceEvents.some((e) => e.type === "folders"),
        "Alice should receive folders event",
      );
      assert.equal(bobEvents.length, 0);
    } finally {
      stopAlice();
      stopBob();
    }
  } finally {
    await instance.close();
  }
});
