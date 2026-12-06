import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { FormdApi, type DocumentPersistence } from "@formd/client";
import { toPresenceUser } from "@formd/shared";
import type { createFormdServer } from "../src/server";

export async function listen(instance: Awaited<ReturnType<typeof createFormdServer>>) {
  return new Promise<number>((resolve) => {
    instance.server.listen(0, "127.0.0.1", () => {
      resolve((instance.server.address() as AddressInfo).port);
    });
  });
}

export async function until(condition: () => boolean, message: string, timeoutMs = 4000) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    if (condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }

  throw new Error(message);
}

export async function createAuthedClient(
  apiUrl: string,
  name: string,
  options?: { persistence?: DocumentPersistence },
) {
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
    persistence: options?.persistence,
  });
}
