import assert from 'node:assert/strict';
import test from 'node:test';
import { createFormdServer } from '../src/server.js';
import { createMemoryStore } from './memory-store.js';

async function startServer() {
  const store = createMemoryStore();
  const instance = await createFormdServer(store, ['http://localhost:5173']);
  return instance;
}

test('user auth lifecycle: register, login, me, update profile, logout', async () => {
  const { app, close } = await startServer();
  try {
    // Unauthenticated access is rejected
    const unauth = await app.request('/api/documents');
    assert.equal(unauth.status, 401);

    // Register user A
    const regRes = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'Alice',
        password: 'password123',
        displayName: 'Alice Lin',
      }),
    });
    assert.equal(regRes.status, 201);
    const regData = (await regRes.json()) as {
      token: string;
      user: { id: string; username: string; displayName: string };
    };
    assert.equal(regData.user.username, 'alice');
    assert.equal(regData.user.displayName, 'Alice Lin');
    assert.ok(regData.token.length > 20);

    // Duplicate username fails with 409
    const dupRes = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'alice', password: 'password123' }),
    });
    assert.equal(dupRes.status, 409);

    // Me endpoint returns current user
    const meRes = await app.request('/api/auth/me', {
      headers: { Authorization: `Bearer ${regData.token}` },
    });
    assert.equal(meRes.status, 200);
    const meData = (await meRes.json()) as { user: { id: string } };
    assert.equal(meData.user.id, regData.user.id);

    // Update profile
    const patchRes = await app.request('/api/auth/me', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regData.token}`,
      },
      body: JSON.stringify({ displayName: 'Alice Updated', avatarColor: '#123456' }),
    });
    assert.equal(patchRes.status, 200);
    const patchData = (await patchRes.json()) as {
      user: { displayName: string; avatarColor: string };
    };
    assert.equal(patchData.user.displayName, 'Alice Updated');
    assert.equal(patchData.user.avatarColor, '#123456');

    // Logout revokes token
    const logoutRes = await app.request('/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${regData.token}` },
    });
    assert.equal(logoutRes.status, 200);

    const afterLogout = await app.request('/api/auth/me', {
      headers: { Authorization: `Bearer ${regData.token}` },
    });
    assert.equal(afterLogout.status, 401);

    // Login with wrong password fails
    const badLogin = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'alice', password: 'wrong' }),
    });
    assert.equal(badLogin.status, 401);

    // Login with valid password succeeds
    const loginRes = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'alice', password: 'password123' }),
    });
    assert.equal(loginRes.status, 200);
  } finally {
    await close();
  }
});

test('per-user pin and favorite isolation, sorting, and filtering', async () => {
  const { app, close } = await startServer();
  try {
    const regA = (await (
      await app.request('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'user_a', password: 'password123' }),
      })
    ).json()) as { token: string; user: { id: string } };

    const regB = (await (
      await app.request('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'user_b', password: 'password123' }),
      })
    ).json()) as { token: string; user: { id: string } };

    const headersA = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${regA.token}`,
    };
    const headersB = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${regB.token}`,
    };

    // Create two documents
    const doc1 = (await (
      await app.request('/api/documents', {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({ title: 'Doc 1', content: 'hello' }),
      })
    ).json()) as { id: string; isPinned: boolean; isFavorited: boolean };
    assert.equal(doc1.isPinned, false);
    assert.equal(doc1.isFavorited, false);

    const doc2 = (await (
      await app.request('/api/documents', {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({ title: 'Doc 2', content: 'world' }),
      })
    ).json()) as { id: string };

    // User A pins & favorites Doc 1
    const stateRes = await app.request(`/api/documents/${doc1.id}/state`, {
      method: 'PATCH',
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
      await app.request('/api/documents', { headers: headersA })
    ).json()) as Array<{ id: string; isPinned: boolean; isFavorited: boolean }>;
    assert.equal(listA[0].id, doc1.id);
    assert.equal(listA[0].isPinned, true);
    assert.equal(listA[1].id, doc2.id);

    // User B does NOT see Doc 1 as pinned or favorited
    const listB = (await (
      await app.request('/api/documents', { headers: headersB })
    ).json()) as Array<{ id: string; isPinned: boolean; isFavorited: boolean }>;
    const doc1ForB = listB.find((d) => d.id === doc1.id)!;
    assert.equal(doc1ForB.isPinned, false);
    assert.equal(doc1ForB.isFavorited, false);

    // Filter by favorited=true for User A
    const favA = (await (
      await app.request('/api/documents?favorited=true', { headers: headersA })
    ).json()) as Array<{ id: string }>;
    assert.deepEqual(
      favA.map((d) => d.id),
      [doc1.id],
    );

    // Filter by pinned=true for User B is empty
    const pinB = (await (
      await app.request('/api/documents?pinned=true', { headers: headersB })
    ).json()) as Array<{ id: string }>;
    assert.deepEqual(pinB, []);

    // User A unpins and unfavorites Doc 1
    const clearRes = await app.request(`/api/documents/${doc1.id}/state`, {
      method: 'PATCH',
      headers: headersA,
      body: JSON.stringify({ pinned: false, favorited: false }),
    });
    assert.equal(clearRes.status, 200);
    const cleared = (await clearRes.json()) as {
      isPinned: boolean;
      pinnedAt: string | null;
      isFavorited: boolean;
      favoritedAt: string | null;
    };
    assert.equal(cleared.isPinned, false);
    assert.equal(cleared.pinnedAt, null);
    assert.equal(cleared.isFavorited, false);
    assert.equal(cleared.favoritedAt, null);

    // Non-owner cannot rename or delete another user's document (403)
    const forbiddenRename = await app.request(`/api/documents/${doc1.id}`, {
      method: 'PATCH',
      headers: headersB,
      body: JSON.stringify({ title: 'Hijacked' }),
    });
    assert.equal(forbiddenRename.status, 403);

    const forbiddenDelete = await app.request(`/api/documents/${doc1.id}`, {
      method: 'DELETE',
      headers: headersB,
    });
    assert.equal(forbiddenDelete.status, 403);
  } finally {
    await close();
  }
});
