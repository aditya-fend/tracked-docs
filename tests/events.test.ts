import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createUser, type User } from "@/lib/auth";
import { createDocument } from "@/lib/documents";
import { createLink } from "@/lib/links";
import { createLinkAccess, recordView } from "@/lib/access";
import { recordPageEvent } from "@/lib/events";
import { query } from "@/lib/db";
import { closeDatabase, resetDatabase } from "./helpers/db";
import { makePdf } from "./helpers/pdf";

describe("page events", () => {
  let owner: User;
  let documentId: string;

  beforeEach(async () => {
    await resetDatabase();
    owner = await createUser("owner@example.com", "password123");
    const doc = await createDocument(owner.id, {
      title: "Deck",
      filename: "deck.pdf",
      bytes: await makePdf(2),
    });
    documentId = doc.id;
  });

  it("records a page event and keeps the greatest duration on retries", async () => {
    const created = await createLink(owner.id, documentId, {
      expiresAt: null,
      passcode: null,
    });
    if (!created) throw new Error("link not created");
    const { viewId } = await recordView(created.link.id, randomUUID());

    await expect(
      recordPageEvent({
        token: created.token,
        viewId,
        pageNumber: 1,
        durationMs: 1200,
        req: { headers: {} },
      }),
    ).resolves.toBe(true);

    const firstRows = await query<{
      id: string;
      duration_ms: number;
    }>("SELECT id, duration_ms FROM page_events WHERE view_id = $1", [viewId]);
    expect(firstRows).toHaveLength(1);
    expect(firstRows[0].duration_ms).toBe(1200);

    await recordPageEvent({
      token: created.token,
      viewId,
      pageNumber: 1,
      durationMs: 700,
      req: { headers: {} },
    });
    await recordPageEvent({
      token: created.token,
      viewId,
      pageNumber: 1,
      durationMs: 2500,
      req: { headers: {} },
    });

    const rows = await query<{
      id: string;
      duration_ms: number;
      link_id: string;
    }>("SELECT id, duration_ms, link_id FROM page_events WHERE view_id = $1", [
      viewId,
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(firstRows[0].id);
    expect(rows[0].duration_ms).toBe(2500);
    expect(rows[0].link_id).toBe(created.link.id);
  });

  it("rejects a view id belonging to a different link", async () => {
    const first = await createLink(owner.id, documentId, {
      expiresAt: null,
      passcode: null,
    });
    const second = await createLink(owner.id, documentId, {
      expiresAt: null,
      passcode: null,
    });
    if (!first || !second) throw new Error("link not created");
    const { viewId: otherViewId } = await recordView(
      second.link.id,
      randomUUID(),
    );

    await expect(
      recordPageEvent({
        token: first.token,
        viewId: otherViewId,
        pageNumber: 1,
        durationMs: 100,
        req: { headers: {} },
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("validates page number and duration", async () => {
    const created = await createLink(owner.id, documentId, {
      expiresAt: null,
      passcode: null,
    });
    if (!created) throw new Error("link not created");
    const { viewId } = await recordView(created.link.id, randomUUID());

    for (const input of [
      { pageNumber: 0, durationMs: 100 },
      { pageNumber: 1.5, durationMs: 100 },
      { pageNumber: 1001, durationMs: 100 },
      { pageNumber: 1, durationMs: -1 },
      { pageNumber: 1, durationMs: 3_600_001 },
      { pageNumber: "1", durationMs: 100 },
      { pageNumber: 1, durationMs: 100, viewId: "not-a-uuid" },
    ]) {
      await expect(
        recordPageEvent({
          token: created.token,
          viewId: input.viewId ?? viewId,
          pageNumber: input.pageNumber,
          durationMs: input.durationMs,
          req: { headers: {} },
        }),
      ).rejects.toMatchObject({ code: "INVALID_EVENT" });
    }
  });

  it("enforces link status and passcode access", async () => {
    const openLink = await createLink(owner.id, documentId, {
      expiresAt: null,
      passcode: null,
    });
    if (!openLink) throw new Error("link not created");
    const { viewId } = await recordView(openLink.link.id, randomUUID());

    await expect(
      recordPageEvent({
        token: "invalid-token",
        viewId,
        pageNumber: 1,
        durationMs: 10,
        req: { headers: {} },
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    const protectedLink = await createLink(owner.id, documentId, {
      expiresAt: null,
      passcode: "secret-passcode",
    });
    if (!protectedLink) throw new Error("link not created");
    const { viewId: protectedViewId } = await recordView(
      protectedLink.link.id,
      randomUUID(),
    );

    await expect(
      recordPageEvent({
        token: protectedLink.token,
        viewId: protectedViewId,
        pageNumber: 1,
        durationMs: 10,
        req: { headers: {} },
      }),
    ).rejects.toMatchObject({ code: "PASSCODE_REQUIRED" });

    const access = await createLinkAccess(protectedLink.link.id);
    await expect(
      recordPageEvent({
        token: protectedLink.token,
        viewId: protectedViewId,
        pageNumber: 1,
        durationMs: 10,
        req: {
          headers: {
            cookie: `view_access=${protectedLink.link.id}:${access.token}`,
          },
        },
      }),
    ).resolves.toBe(true);

    await query(
      "UPDATE links SET expires_at = now() - interval '1 second' WHERE id = $1",
      [openLink.link.id],
    );
    await expect(
      recordPageEvent({
        token: openLink.token,
        viewId,
        pageNumber: 1,
        durationMs: 10,
        req: { headers: {} },
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

afterAll(async () => {
  await closeDatabase();
});
