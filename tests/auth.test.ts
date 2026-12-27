import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { hashSecret, verifySecret } from "@/lib/passwords";
import {
  createSession,
  createUser,
  getAuthenticatedUser,
  requireUser,
  verifyLogin,
} from "@/lib/auth";
import { hashToken } from "@/lib/tokens";
import { query } from "@/lib/db";
import { closeDatabase, resetDatabase } from "./helpers/db";
import { createApiContext } from "./helpers/http";

describe("owner auth", () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it("hashes secrets with a different salt and verifies them", async () => {
    const first = await hashSecret("correct horse battery staple");
    const second = await hashSecret("correct horse battery staple");

    expect(first).not.toBe("correct horse battery staple");
    expect(first.startsWith("scrypt$")).toBe(true);
    expect(first).not.toBe(second);
    await expect(verifySecret("correct horse battery staple", first)).resolves.toBe(
      true,
    );
    await expect(verifySecret("wrong password", first)).resolves.toBe(false);
  });

  it("creates users, normalizes email, and rejects duplicates", async () => {
    const user = await createUser("  Owner@Example.com ", "password123");
    expect(user.email).toBe("owner@example.com");

    await expect(
      createUser("owner@example.com", "anotherpass"),
    ).rejects.toMatchObject({ code: "EMAIL_TAKEN" });
    await expect(
      createUser("not-an-email", "password123"),
    ).rejects.toMatchObject({ code: "INVALID_EMAIL" });
    await expect(
      createUser("short@example.com", "short"),
    ).rejects.toMatchObject({ code: "INVALID_PASSWORD" });
  });

  it("returns null for wrong credentials and the user for valid credentials", async () => {
    const user = await createUser("owner@example.com", "password123");

    await expect(
      verifyLogin("owner@example.com", "wrong-password"),
    ).resolves.toBeNull();
    await expect(
      verifyLogin("OWNER@example.com", "password123"),
    ).resolves.toEqual(user);
  });

  it("stores only a session token hash", async () => {
    const user = await createUser("owner@example.com", "password123");
    const session = await createSession(user.id);

    const rows = await query<{ token_hash: string }>(
      "SELECT token_hash FROM sessions WHERE user_id = $1",
      [user.id],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].token_hash).toBe(hashToken(session.token));
    expect(rows[0].token_hash).not.toBe(session.token);

    await expect(
      getAuthenticatedUser({ headers: { cookie: `sid=${session.token}` } }),
    ).resolves.toEqual(user);
  });

  it("rejects expired sessions", async () => {
    const user = await createUser("owner@example.com", "password123");
    const session = await createSession(user.id);
    await query(
      "UPDATE sessions SET expires_at = now() - interval '1 minute' WHERE user_id = $1",
      [user.id],
    );

    await expect(
      getAuthenticatedUser({ headers: { cookie: `sid=${session.token}` } }),
    ).resolves.toBeNull();
  });

  it("requireUser returns 401 without a session cookie", async () => {
    const context = createApiContext();
    const user = await requireUser(context.req, context.res);
    const result = context.result();

    expect(user).toBeNull();
    expect(result.status).toBe(401);
    expect(result.body).toEqual({ error: "unauthorized" });
  });
});

afterAll(async () => {
  await closeDatabase();
});
