import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createSession, createUser, serializeSessionCookie, type User } from "@/lib/auth";
import { createDocument } from "@/lib/documents";
import { createLink, revokeLink } from "@/lib/links";
import { serializeViewAccessCookie } from "@/lib/access";
import { getLinkAnalytics } from "@/lib/analytics";
import { query } from "@/lib/db";
import { closeDatabase, resetDatabase } from "./helpers/db";
import {
  cookieHeader,
  invoke,
  setCookieHeader,
} from "./helpers/http";
import { makePdf } from "./helpers/pdf";
import signupHandler from "@/pages/api/auth/signup";
import documentHandler from "@/pages/api/documents/[id]";
import documentLinksHandler from "@/pages/api/documents/[id]/links";
import revokeHandler from "@/pages/api/links/[id]/revoke";
import rotateHandler from "@/pages/api/links/[id]/rotate";
import unlockHandler from "@/pages/api/viewer/[token]/unlock";
import fileHandler from "@/pages/api/viewer/[token]/file";
import eventsHandler from "@/pages/api/viewer/[token]/events";

async function makeUser(email: string): Promise<User> {
  return createUser(email, "password123");
}

async function sessionCookie(user: User): Promise<string> {
  const session = await createSession(user.id);
  return cookieHeader({ sid: session.token });
}

describe("security matrix", () => {
  let owner: User;
  let other: User;
  let ownerCookie: string;
  let otherCookie: string;
  let documentId: string;

  beforeEach(async () => {
    await resetDatabase();
    owner = await makeUser("owner@example.com");
    other = await makeUser("other@example.com");
    ownerCookie = await sessionCookie(owner);
    otherCookie = await sessionCookie(other);
    const doc = await createDocument(owner.id, {
      title: "Private deck",
      filename: "private.pdf",
      bytes: await makePdf(2),
    });
    documentId = doc.id;
  });

  it("blocks cross-owner document, link, and analytics access with 404", async () => {
    const created = await createLink(owner.id, documentId, {
      expiresAt: null,
      passcode: null,
    });
    if (!created) throw new Error("link not created");

    const deleteResult = await invoke(documentHandler, {
      method: "DELETE",
      query: { id: documentId },
      headers: { cookie: otherCookie },
    });
    expect(deleteResult.status).toBe(404);

    const createResult = await invoke(documentLinksHandler, {
      method: "POST",
      query: { id: documentId },
      headers: { cookie: otherCookie },
      body: {},
    });
    expect(createResult.status).toBe(404);

    const revokeResult = await invoke(revokeHandler, {
      method: "POST",
      query: { id: created.link.id },
      headers: { cookie: otherCookie },
    });
    expect(revokeResult.status).toBe(404);

    const rotateResult = await invoke(rotateHandler, {
      method: "POST",
      query: { id: created.link.id },
      headers: { cookie: otherCookie },
    });
    expect(rotateResult.status).toBe(404);

    await expect(getLinkAnalytics(other.id, created.link.id)).resolves.toBeNull();

    const stillThere = await query("SELECT 1 FROM documents WHERE id = $1", [
      documentId,
    ]);
    expect(stillThere).toHaveLength(1);
  });

  it("returns a uniform 404 for invalid, expired, and revoked tokens", async () => {
    const expired = await createLink(owner.id, documentId, {
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      passcode: "passcode",
    });
    const revoked = await createLink(owner.id, documentId, {
      expiresAt: null,
      passcode: "passcode",
    });
    if (!expired || !revoked) throw new Error("link not created");
    await query(
      "UPDATE links SET expires_at = now() - interval '1 second' WHERE id = $1",
      [expired.link.id],
    );
    await revokeLink(owner.id, revoked.link.id);

    const cases = [
      "not-a-real-token",
      expired.token,
      revoked.token,
    ];
    for (const token of cases) {
      const file = await invoke(fileHandler, {
        method: "GET",
        query: { token },
      });
      expect(file.status).toBe(404);
      expect(file.body).toEqual({ error: "not_found" });
      expect(file.raw).toBeNull();

      const events = await invoke(eventsHandler, {
        method: "POST",
        query: { token },
        body: { viewId: "00000000-0000-0000-0000-000000000000", pageNumber: 1, durationMs: 0 },
      });
      expect(events.status).toBe(404);
      expect(events.body).toEqual({ error: "not_found" });

      const unlock = await invoke(unlockHandler, {
        method: "POST",
        query: { token },
        body: { passcode: "passcode" },
      });
      expect(unlock.status).toBe(404);
      expect(unlock.body).toEqual({ error: "not_found" });
    }
  });

  it("returns 403 for protected link APIs without a passcode session and leaks no PDF", async () => {
    const created = await createLink(owner.id, documentId, {
      expiresAt: null,
      passcode: "correct-horse",
    });
    if (!created) throw new Error("link not created");

    const file = await invoke(fileHandler, {
      method: "GET",
      query: { token: created.token },
    });
    expect(file.status).toBe(403);
    expect(file.body).toEqual({ error: "passcode_required" });
    expect(file.raw).toBeNull();
    expect(file.text ?? "").not.toContain("%PDF");

    const events = await invoke(eventsHandler, {
      method: "POST",
      query: { token: created.token },
      headers: { cookie: ownerCookie },
      body: {
        viewId: "00000000-0000-0000-0000-000000000000",
        pageNumber: 1,
        durationMs: 0,
      },
    });
    expect(events.status).toBe(403);
    expect(events.body).toEqual({ error: "passcode_required" });
  });

  it("serves the PDF with required security headers after unlock", async () => {
    const created = await createLink(owner.id, documentId, {
      expiresAt: null,
      passcode: "correct-horse",
    });
    if (!created) throw new Error("link not created");

    const unlock = await invoke(unlockHandler, {
      method: "POST",
      query: { token: created.token },
      body: { passcode: "correct-horse" },
    });
    expect(unlock.status).toBe(200);
    const setCookie = setCookieHeader(unlock.headers["set-cookie"]);
    expect(setCookie).toHaveLength(1);
    const accessCookie = setCookie[0].split(";")[0];
    expect(accessCookie).toMatch(/^view_access=/);

    const file = await invoke(fileHandler, {
      method: "GET",
      query: { token: created.token },
      headers: { cookie: accessCookie },
    });
    expect(file.status).toBe(200);
    expect(file.headers["content-type"]).toBe("application/pdf");
    expect(file.headers["cache-control"]).toBe("private, no-store");
    expect(file.headers["referrer-policy"]).toBe("no-referrer");
    expect(file.headers["x-robots-tag"]).toBe("noindex");
    expect(file.headers["x-content-type-options"]).toBe("nosniff");
    expect(file.raw?.subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });

  it("rejects non-object JSON bodies with 400 instead of crashing", async () => {
    const signup = await invoke(signupHandler, { method: "POST", body: null });
    expect(signup.status).toBe(400);
    expect(signup.body).toEqual({ error: "invalid_json" });

    const links = await invoke(documentLinksHandler, {
      method: "POST",
      query: { id: documentId },
      headers: { cookie: ownerCookie },
      body: null,
    });
    expect(links.status).toBe(400);
    expect(links.body).toEqual({ error: "invalid_json" });
  });

  it("rejects malformed expiry and passcode types instead of weakening link protection", async () => {
    const malformedPasscodes = [1234, ["passcode"], { value: "passcode" }];
    for (const passcode of malformedPasscodes) {
      const result = await invoke(documentLinksHandler, {
        method: "POST",
        query: { id: documentId },
        headers: { cookie: ownerCookie },
        body: { expiresAt: null, passcode },
      });
      expect(result.status).toBe(400);
      expect(result.body).toEqual({ error: "invalid_passcode" });
    }

    const malformedExpiries = [1_900_000_000_000, ["2099-01-01T00:00:00.000Z"]];
    for (const expiresAt of malformedExpiries) {
      const result = await invoke(documentLinksHandler, {
        method: "POST",
        query: { id: documentId },
        headers: { cookie: ownerCookie },
        body: { expiresAt, passcode: "passcode" },
      });
      expect(result.status).toBe(400);
      expect(result.body).toEqual({ error: "invalid_expiry" });
    }

    const rows = await query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM links WHERE document_id = $1",
      [documentId],
    );
    expect(rows[0].count).toBe(0);
  });

  it("sets HttpOnly and SameSite=Lax cookies, adding Secure in production", () => {
    const expiresAt = new Date(Date.now() + 3_600_000);
    const original = process.env.NODE_ENV;

    const session = serializeSessionCookie("token", expiresAt);
    const access = serializeViewAccessCookie("link", "token", expiresAt);
    for (const cookie of [session, access]) {
      expect(cookie).toContain("HttpOnly");
      expect(cookie).toContain("SameSite=Lax");
      expect(cookie).not.toContain("Secure");
    }

    Object.assign(process.env, { NODE_ENV: "production" });
    try {
      expect(serializeSessionCookie("token", expiresAt)).toContain("; Secure");
      expect(serializeViewAccessCookie("link", "token", expiresAt)).toContain(
        "; Secure",
      );
    } finally {
      Object.assign(process.env, { NODE_ENV: original });
    }
  });
});

afterAll(async () => {
  await closeDatabase();
});
