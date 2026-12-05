import assert from "node:assert/strict";
import test from "node:test";
import { createFormdServer } from "../src/server.js";
import { createMemoryStore } from "./memory-store.js";

async function startServer() {
  const store = createMemoryStore();
  return createFormdServer(store, ["http://localhost:5173"]);
}

async function signUpEmail(
  app: Awaited<ReturnType<typeof createFormdServer>>["app"],
  input: { email: string; password: string; name: string },
) {
  const res = await app.request("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const token = res.headers.get("set-auth-token") || "";
  const body = (await res.json()) as {
    token?: string;
    user?: { id: string; email: string; name: string };
  };
  return { status: res.status, token: token || body.token || "", body };
}

test("Better Auth email+password lifecycle: sign-up, sign-in, get-session, sign-out", async () => {
  const { app, close } = await startServer();
  try {
    const unauth = await app.request("/api/documents");
    assert.equal(unauth.status, 401);

    const reg = await signUpEmail(app, {
      email: "alice@example.com",
      password: "password123",
      name: "Alice Lin",
    });
    assert.equal(reg.status, 200);
    assert.equal(reg.body.user?.email, "alice@example.com");
    assert.equal(reg.body.user?.name, "Alice Lin");
    assert.ok(reg.token.length > 10);

    // Duplicate email fails
    const dup = await signUpEmail(app, {
      email: "alice@example.com",
      password: "password123",
      name: "Alice 2",
    });
    assert.ok(dup.status >= 400);

    // Session endpoint works with Bearer token
    const sessionRes = await app.request("/api/auth/get-session", {
      headers: { Authorization: `Bearer ${reg.token}` },
    });
    assert.equal(sessionRes.status, 200);
    const sessionData = (await sessionRes.json()) as {
      user: { id: string; email: string };
    };
    assert.equal(sessionData.user.email, "alice@example.com");

    // Sign out revokes session
    const outRes = await app.request("/api/auth/sign-out", {
      method: "POST",
      headers: { Authorization: `Bearer ${reg.token}` },
    });
    assert.equal(outRes.status, 200);

    const afterOut = await app.request("/api/documents", {
      headers: { Authorization: `Bearer ${reg.token}` },
    });
    assert.equal(afterOut.status, 401);

    // Sign in with email + password succeeds
    const signInRes = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "alice@example.com",
        password: "password123",
      }),
    });
    assert.equal(signInRes.status, 200);
    const newToken = signInRes.headers.get("set-auth-token");
    assert.ok(newToken);
  } finally {
    await close();
  }
});

test("per-user pin/favorite isolation, sorting, filtering, and ownership guard", async () => {
  const { app, close } = await startServer();
  try {
    const userA = await signUpEmail(app, {
      email: "a@example.com",
      password: "password123",
      name: "User A",
    });
    const userB = await signUpEmail(app, {
      email: "b@example.com",
      password: "password123",
      name: "User B",
    });

    const headersA = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${userA.token}`,
    };
    const headersB = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${userB.token}`,
    };

    const doc1 = (await (
      await app.request("/api/documents", {
        method: "POST",
        headers: headersA,
        body: JSON.stringify({ title: "Doc 1", content: "hello" }),
      })
    ).json()) as { id: string; isPinned: boolean; isFavorited: boolean };
    assert.equal(doc1.isPinned, false);
    assert.equal(doc1.isFavorited, false);

    const doc2 = (await (
      await app.request("/api/documents", {
        method: "POST",
        headers: headersA,
        body: JSON.stringify({ title: "Doc 2", content: "world" }),
      })
    ).json()) as { id: string };

    // User A pins & favorites Doc 1
    const stateRes = await app.request(`/api/documents/${doc1.id}/state`, {
      method: "PATCH",
      headers: headersA,
      body: JSON.stringify({ pinned: true, favorited: true }),
    });
    assert.equal(stateRes.status, 200);
    const updatedDoc1 = (await stateRes.json()) as {
      isPinned: boolean;
      pinnedAt: string | null;
      isFavorited: boolean;
      favoritedAt: string | null;
    };
    assert.equal(updatedDoc1.isPinned, true);
    assert.ok(updatedDoc1.pinnedAt);
    assert.equal(updatedDoc1.isFavorited, true);
    assert.ok(updatedDoc1.favoritedAt);

    // User A sees Doc 1 first because it is pinned
    const listA = (await (
      await app.request("/api/documents", { headers: headersA })
    ).json()) as Array<{ id: string; isPinned: boolean; isFavorited: boolean }>;
    assert.equal(listA[0].id, doc1.id);
    assert.equal(listA[1].id, doc2.id);

    // Share Doc 1 with User B as viewer so User B can access it,
    // and verify User B does NOT see User A's pin/favorite state.
    const shareRes = await app.request(`/api/documents/${doc1.id}/members`, {
      method: "POST",
      headers: headersA,
      body: JSON.stringify({ email: "b@example.com", role: "viewer" }),
    });
    assert.equal(shareRes.status, 201);

    const listB = (await (
      await app.request("/api/documents", { headers: headersB })
    ).json()) as Array<{ id: string; isPinned: boolean; isFavorited: boolean }>;
    const doc1ForB = listB.find((d) => d.id === doc1.id)!;
    assert.equal(doc1ForB.isPinned, false);
    assert.equal(doc1ForB.isFavorited, false);

    // Filter by favorited=true for User A
    const favA = (await (
      await app.request("/api/documents?favorited=true", { headers: headersA })
    ).json()) as Array<{ id: string }>;
    assert.deepEqual(
      favA.map((d) => d.id),
      [doc1.id],
    );

    // Non-owner cannot rename or delete another user's document (403)
    const forbiddenRename = await app.request(`/api/documents/${doc1.id}`, {
      method: "PATCH",
      headers: headersB,
      body: JSON.stringify({ title: "Hijacked" }),
    });
    assert.equal(forbiddenRename.status, 403);

    const forbiddenDelete = await app.request(`/api/documents/${doc1.id}`, {
      method: "DELETE",
      headers: headersB,
    });
    assert.equal(forbiddenDelete.status, 403);
  } finally {
    await close();
  }
});
