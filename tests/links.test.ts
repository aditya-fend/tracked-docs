import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createUser, type User } from "@/lib/auth";
import { createDocument } from "@/lib/documents";
import { createLinkAccess, getActiveLinkByToken } from "@/lib/access";
import {
  createLink,
  listLinksForDocument,
  revokeLink,
  rotateLink,
} from "@/lib/links";
import { verifySecret } from "@/lib/passwords";
import { hashToken } from "@/lib/tokens";
import { query } from "@/lib/db";
import { closeDatabase, resetDatabase } from "./helpers/db";
import { makePdf } from "./helpers/pdf";

async function makeUser(email: string): Promise<User> {
  return createUser(email, "password123");
}

describe("tracked links", () => {
  let owner: User;
  let other: User;
  let documentId: string;

  beforeEach(async () => {
    await resetDatabase();
    owner = await makeUser("owner@example.com");
    other = await makeUser("other@example.com");
    const doc = await createDocument(owner.id, {
      title: "Deck",
      filename: "deck.pdf",
      bytes: await makePdf(1),
    });
    documentId = doc.id;
  });

  it("hashes tokens and passcodes and returns the token once", async () => {
    const created = await createLink(owner.id, documentId, {
      expiresAt: null,
      passcode: "482913",
    });
    expect(created).not.toBeNull();
    if (!created) return;

    expect(created.token.length).toBeGreaterThanOrEqual(40);
    expect(created.link).toMatchObject({
      documentId,
      hasPasscode: true,
      status: "active",
    });
    expect(created.link).not.toHaveProperty("token");

    const rows = await query<{ token_hash: string; passcode_hash: string }>(
      "SELECT token_hash, passcode_hash FROM links WHERE id = $1",
      [created.link.id],
    );
    expect(rows[0].token_hash).toBe(hashToken(created.token));
    expect(rows[0].token_hash).not.toBe(created.token);
    expect(rows[0].passcode_hash).not.toBe("482913");
    await expect(verifySecret("482913", rows[0].passcode_hash)).resolves.toBe(
      true,
    );
  });

  it("validates expiry and passcode input", async () => {
    await expect(
      createLink(owner.id, documentId, {
        expiresAt: new Date(Date.now() - 60_000).toISOString(),
        passcode: null,
      }),
    ).rejects.toMatchObject({ code: "INVALID_EXPIRY" });
    await expect(
      createLink(owner.id, documentId, {
        expiresAt: "not-a-date",
        passcode: null,
      }),
    ).rejects.toMatchObject({ code: "INVALID_EXPIRY" });
    await expect(
      createLink(owner.id, documentId, { expiresAt: null, passcode: "123" }),
    ).rejects.toMatchObject({ code: "INVALID_PASSCODE" });
    await expect(
      createLink(owner.id, documentId, {
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        passcode: "1234",
      }),
    ).resolves.not.toBeNull();
  });

  it("isolates link operations between owners", async () => {
    const created = await createLink(owner.id, documentId, {
      expiresAt: null,
      passcode: null,
    });
    if (!created) throw new Error("link not created");

    await expect(
      createLink(other.id, documentId, { expiresAt: null, passcode: null }),
    ).resolves.toBeNull();
    await expect(
      listLinksForDocument(other.id, documentId),
    ).resolves.toBeNull();
    await expect(revokeLink(other.id, created.link.id)).resolves.toBe(false);
    await expect(rotateLink(other.id, created.link.id)).resolves.toBeNull();

    const listed = await listLinksForDocument(owner.id, documentId);
    expect(listed).toHaveLength(1);
    expect(listed?.[0]).not.toHaveProperty("token");
  });

  it("revoking a link clears access sessions and deactivates the token", async () => {
    const created = await createLink(owner.id, documentId, {
      expiresAt: null,
      passcode: "passcode",
    });
    if (!created) throw new Error("link not created");
    await createLinkAccess(created.link.id);
    await createLinkAccess(created.link.id);

    await expect(revokeLink(owner.id, created.link.id)).resolves.toBe(true);
    const rows = await query<{ revoked_at: Date | null }>(
      "SELECT revoked_at FROM links WHERE id = $1",
      [created.link.id],
    );
    expect(rows[0].revoked_at).not.toBeNull();
    const access = await query("SELECT 1 FROM link_access WHERE link_id = $1", [
      created.link.id,
    ]);
    expect(access).toHaveLength(0);
    await expect(getActiveLinkByToken(created.token)).resolves.toBeNull();
  });

  it("rotating replaces the token, clears access sessions, and invalidates the old token", async () => {
    const created = await createLink(owner.id, documentId, {
      expiresAt: null,
      passcode: "passcode",
    });
    if (!created) throw new Error("link not created");
    await createLinkAccess(created.link.id);

    const rotated = await rotateLink(owner.id, created.link.id);
    expect(rotated).not.toBeNull();
    if (!rotated) return;

    expect(rotated.token).not.toBe(created.token);
    const rows = await query<{ token_hash: string }>(
      "SELECT token_hash FROM links WHERE id = $1",
      [created.link.id],
    );
    expect(rows[0].token_hash).toBe(hashToken(rotated.token));
    expect(rows[0].token_hash).not.toBe(hashToken(created.token));

    const access = await query("SELECT 1 FROM link_access WHERE link_id = $1", [
      created.link.id,
    ]);
    expect(access).toHaveLength(0);
    await expect(getActiveLinkByToken(created.token)).resolves.toBeNull();
    await expect(getActiveLinkByToken(rotated.token)).resolves.not.toBeNull();
  });
});

afterAll(async () => {
  await closeDatabase();
});
