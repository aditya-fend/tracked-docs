import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createUser, type User } from "@/lib/auth";
import { createDocument } from "@/lib/documents";
import {
  createLinkAccess,
  getActiveLinkByToken,
  hasLinkAccess,
  serializeViewAccessCookie,
  unlockLink,
} from "@/lib/access";
import { createLink, revokeLink, rotateLink } from "@/lib/links";
import { hashToken } from "@/lib/tokens";
import { query } from "@/lib/db";
import { closeDatabase, resetDatabase } from "./helpers/db";
import { makePdf } from "./helpers/pdf";

function viewCookie(linkId: string, token: string): string {
  return `view_access=${linkId}:${token}`;
}

describe("viewer link access", () => {
  let owner: User;
  let documentId: string;

  beforeEach(async () => {
    await resetDatabase();
    owner = await createUser("owner@example.com", "password123");
    const doc = await createDocument(owner.id, {
      title: "Deck",
      filename: "deck.pdf",
      bytes: await makePdf(1),
    });
    documentId = doc.id;
  });

  it("returns null for invalid, revoked, and expired tokens", async () => {
    await expect(getActiveLinkByToken("invalid-token")).resolves.toBeNull();

    const revokedLink = await createLink(owner.id, documentId, {
      expiresAt: null,
      passcode: null,
    });
    if (!revokedLink) throw new Error("link not created");
    await revokeLink(owner.id, revokedLink.link.id);
    await expect(getActiveLinkByToken(revokedLink.token)).resolves.toBeNull();

    const expiringLink = await createLink(owner.id, documentId, {
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      passcode: null,
    });
    if (!expiringLink) throw new Error("link not created");
    await query(
      "UPDATE links SET expires_at = now() - interval '1 second' WHERE id = $1",
      [expiringLink.link.id],
    );
    await expect(getActiveLinkByToken(expiringLink.token)).resolves.toBeNull();
  });

  it("unlocks only with the correct passcode and stores a hashed access token", async () => {
    const created = await createLink(owner.id, documentId, {
      expiresAt: null,
      passcode: "correct-passcode",
    });
    if (!created) throw new Error("link not created");

    await expect(
      unlockLink(created.link.id, "wrong-passcode"),
    ).resolves.toBeNull();

    const unlocked = await unlockLink(created.link.id, "correct-passcode");
    expect(unlocked).not.toBeNull();
    if (!unlocked) return;

    const rows = await query<{ token_hash: string }>(
      "SELECT token_hash FROM link_access WHERE link_id = $1",
      [created.link.id],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].token_hash).toBe(hashToken(unlocked.accessToken));
    expect(rows[0].token_hash).not.toBe(unlocked.accessToken);
  });

  it("validates view_access cookies per link and expiry", async () => {
    const first = await createLink(owner.id, documentId, {
      expiresAt: null,
      passcode: "passcode-one",
    });
    const second = await createLink(owner.id, documentId, {
      expiresAt: null,
      passcode: "passcode-two",
    });
    if (!first || !second) throw new Error("link not created");
    const access = await createLinkAccess(first.link.id);

    await expect(hasLinkAccess({ headers: {} }, first.link.id)).resolves.toBe(
      false,
    );
    await expect(
      hasLinkAccess(
        { headers: { cookie: viewCookie(first.link.id, access.token) } },
        first.link.id,
      ),
    ).resolves.toBe(true);
    await expect(
      hasLinkAccess(
        { headers: { cookie: viewCookie(second.link.id, access.token) } },
        first.link.id,
      ),
    ).resolves.toBe(false);

    const secondAccess = await createLinkAccess(second.link.id);
    await expect(
      hasLinkAccess(
        { headers: { cookie: viewCookie(first.link.id, secondAccess.token) } },
        first.link.id,
      ),
    ).resolves.toBe(false);

    await query(
      "UPDATE link_access SET expires_at = now() - interval '1 second' WHERE link_id = $1",
      [first.link.id],
    );
    await expect(
      hasLinkAccess(
        { headers: { cookie: viewCookie(first.link.id, access.token) } },
        first.link.id,
      ),
    ).resolves.toBe(false);
  });

  it("revoking or rotating a link kills existing viewer sessions", async () => {
    const toRevoke = await createLink(owner.id, documentId, {
      expiresAt: null,
      passcode: "passcode",
    });
    const toRotate = await createLink(owner.id, documentId, {
      expiresAt: null,
      passcode: "passcode",
    });
    if (!toRevoke || !toRotate) throw new Error("link not created");

    const revokeAccess = await createLinkAccess(toRevoke.link.id);
    const rotateAccess = await createLinkAccess(toRotate.link.id);

    await revokeLink(owner.id, toRevoke.link.id);
    await rotateLink(owner.id, toRotate.link.id);

    await expect(
      hasLinkAccess(
        {
          headers: {
            cookie: viewCookie(toRevoke.link.id, revokeAccess.token),
          },
        },
        toRevoke.link.id,
      ),
    ).resolves.toBe(false);
    await expect(
      hasLinkAccess(
        {
          headers: {
            cookie: viewCookie(toRotate.link.id, rotateAccess.token),
          },
        },
        toRotate.link.id,
      ),
    ).resolves.toBe(false);
  });

  it("serializes viewer cookies with HttpOnly and SameSite flags", () => {
    const cookie = serializeViewAccessCookie("link-id", "token", new Date());
    expect(cookie).toContain("view_access=link-id:token");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
  });
});

afterAll(async () => {
  await closeDatabase();
});
