import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { FormdApi, type DocumentSession } from "@formd/client";
import { toPresenceUser } from "@formd/shared";
import { createFormdServer } from "../src/server";
import { createMemoryStore } from "./memory-store";

async function listen(instance: Awaited<ReturnType<typeof createFormdServer>>) {
  return new Promise<number>((resolve) => {
    instance.server.listen(0, "127.0.0.1", () => {
      resolve((instance.server.address() as AddressInfo).port);
    });
  });
}

async function until(condition: () => boolean, message: string, timeoutMs = 4000) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    if (condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }

  throw new Error(message);
}

async function createAuthedClient(apiUrl: string, name: string) {
  const email = `${name.toLowerCase()}-${randomUUID().slice(0, 8)}@example.com`;
  const response = await fetch(`${apiUrl}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost:5173" },
    body: JSON.stringify({ email, password: "password123456", name }),
  });
  assert.equal(response.status, 200);
  const body = (await response.json()) as {
    user: { id: string; name: string; avatarColor?: string | null };
  };
  const token = response.headers.get("set-auth-token");
  assert.ok(token);

  return new FormdApi(apiUrl, {
    token,
    user: toPresenceUser(body.user, "web"),
  });
}

test("MCP first-class agent workflow: fmd_ token, folders, search, outline/lines, batch edits, comments, and versions", async () => {
  const instance = await createFormdServer(createMemoryStore());
  const port = await listen(instance);
  const apiUrl = `http://127.0.0.1:${port}`;
  const humanClient = await createAuthedClient(apiUrl, "Alice");
  const agentToken = await humanClient.tokens.create("Spec Agent");
  const mcp = new Client({ name: "mcp-test", version: "1.0.0" });
  let humanSession: DocumentSession | undefined;

  try {
    await mcp.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: ["--import", "tsx", fileURLToPath(new URL("../src/mcp/index.ts", import.meta.url))],
        env: {
          FORMD_API_URL: apiUrl,
          FORMD_API_TOKEN: agentToken.token,
          FORMD_AGENT_NAME: "Spec Agent",
        },
      }),
    );

    // 1. Folders & Documents CRUD
    const createdFolder = await mcp.callTool({
      name: "create_folder",
      arguments: { name: "Architecture" },
    });
    const folderId = (createdFolder.structuredContent as { folder: { id: string } }).folder.id;

    const listedFolders = await mcp.callTool({ name: "list_folders", arguments: {} });
    assert.equal(
      (listedFolders.structuredContent as { folders: Array<{ id: string }> }).folders.length,
      1,
    );

    const initialMarkdown = [
      "# System Spec",
      "Intro paragraph.",
      "## Sync Engine",
      "Uses Yjs CRDT for conflict-free merging.",
      "## Search",
      "Supports CJK full-text search.",
    ].join("\n");

    const createdDoc = await mcp.callTool({
      name: "create_document",
      arguments: {
        title: "Core Design",
        content: initialMarkdown,
        folder_id: folderId,
      },
    });
    const docId = (createdDoc.structuredContent as { document: { id: string } }).document.id;

    await mcp.callTool({
      name: "update_document",
      arguments: { id: docId, pinned: true, favorited: true },
    });

    // 2. Full-text search without joining live room
    const search = await mcp.callTool({
      name: "search_documents",
      arguments: { query: "CRDT" },
    });
    const searchResults = (
      search.structuredContent as { results: Array<{ id: string; matches: Array<{ line: number }> }> }
    ).results;
    assert.equal(searchResults.length, 1);
    assert.equal(searchResults[0].id, docId);
    assert.equal(searchResults[0].matches[0]?.line, 4);

    // 3. Fine-grained reading: outline_only, line range, join=false
    const outline = await mcp.callTool({
      name: "read_document",
      arguments: { id: docId, outline_only: true, join: false },
    });
    assert.deepEqual(outline.structuredContent, {
      id: docId,
      totalLines: 6,
      outline: [
        { level: 1, title: "System Spec", line: 1 },
        { level: 2, title: "Sync Engine", line: 3 },
        { level: 2, title: "Search", line: 5 },
      ],
    });

    const slice = await mcp.callTool({
      name: "read_document",
      arguments: { id: docId, start_line: 3, end_line: 4, join: false },
    });
    assert.deepEqual(slice.structuredContent, {
      id: docId,
      markdown: "## Sync Engine\nUses Yjs CRDT for conflict-free merging.",
      startLine: 3,
      endLine: 4,
      totalLines: 6,
    });

    // 4. Live collaborative batch edits + comments synced to human client
    humanSession = humanClient.connect(docId);
    const live = humanSession;
    await until(() => live.status === "connected", "Human editor did not connect");

    const batchEdit = await mcp.callTool({
      name: "edit_document",
      arguments: {
        id: docId,
        edits: [
          { expected: "Intro paragraph.", replacement: "Updated intro." },
          { expected: "Supports CJK full-text search.", replacement: "Supports live CJK search." },
        ],
        preview_ms: 0,
      },
    });
    assert.deepEqual(batchEdit.structuredContent, { id: docId, applied: 2 });

    await until(
      () =>
        live.text.toString().includes("Updated intro.") &&
        live.text.toString().includes("Supports live CJK search."),
      "Batch edits did not sync to human session",
    );

    const comment = await mcp.callTool({
      name: "create_comment",
      arguments: {
        id: docId,
        excerpt: "Updated intro.",
        body: "@Alice please review the updated intro.",
      },
    });
    const threadId = (comment.structuredContent as { threadId: string }).threadId;

    await until(
      () => live.comments.list().some((t) => t.id === threadId),
      "Agent comment did not sync to human session",
    );

    await mcp.callTool({
      name: "reply_comment",
      arguments: { id: docId, thread_id: threadId, body: "Added details." },
    });

    const listedComments = await mcp.callTool({
      name: "list_comments",
      arguments: { id: docId },
    });
    const threads = (
      listedComments.structuredContent as {
        threads: Array<{ id: string; line?: number; messages: Array<{ body: string }> }>;
      }
    ).threads;
    assert.equal(threads.length, 1);
    assert.equal(threads[0].line, 2);
    assert.equal(threads[0].messages.length, 2);

    await mcp.callTool({
      name: "resolve_comment",
      arguments: { id: docId, thread_id: threadId, resolved: true },
    });
    await until(
      () => live.comments.list().find((t) => t.id === threadId)?.resolved === true,
      "Resolved state did not sync",
    );

    // 5. Versions & cleanup
    const createdVersion = await mcp.callTool({
      name: "create_version",
      arguments: { id: docId, label: "Agent checkpoint" },
    });
    assert.equal(
      (createdVersion.structuredContent as { version: { label: string } }).version.label,
      "Agent checkpoint",
    );

    const versions = await mcp.callTool({
      name: "list_versions",
      arguments: { id: docId },
    });
    assert.equal(
      (versions.structuredContent as { versions: Array<{ label: string }> }).versions.length,
      1,
    );

    await mcp.callTool({ name: "close_document", arguments: { id: docId } });
    await mcp.callTool({ name: "delete_document", arguments: { id: docId } });
  } finally {
    humanSession?.destroy();
    await mcp.close();
    await instance.close();
  }
});
