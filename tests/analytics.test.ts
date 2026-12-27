import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createUser, type User } from "@/lib/auth";
import { createDocument } from "@/lib/documents";
import { createLink } from "@/lib/links";
import { getLinkAnalytics } from "@/lib/analytics";
import { query } from "@/lib/db";
import { closeDatabase, resetDatabase } from "./helpers/db";
import { makePdf } from "./helpers/pdf";

async function seedView(
  linkId: string,
  visitorId: string,
  minutesAgo: number,
): Promise<string> {
  const rows = await query<{ id: string }>(
    `INSERT INTO views (link_id, visitor_id, viewed_at)
     VALUES ($1, $2, now() - ($3 || ' minutes')::interval)
     RETURNING id`,
    [linkId, visitorId, String(minutesAgo)],
  );
  return rows[0].id;
}

async function seedPageEvent(
  linkId: string,
  viewId: string,
  pageNumber: number,
  durationMs: number,
): Promise<void> {
  await query(
    `INSERT INTO page_events (view_id, link_id, page_number, duration_ms)
     VALUES ($1, $2, $3, $4)`,
    [viewId, linkId, pageNumber, durationMs],
  );
}

describe("link analytics", () => {
  let owner: User;
  let other: User;
  let documentId: string;
  let linkId: string;

  beforeEach(async () => {
    await resetDatabase();
    owner = await createUser("owner@example.com", "password123");
    other = await createUser("other@example.com", "password123");
    const doc = await createDocument(owner.id, {
      title: "Deck",
      filename: "deck.pdf",
      bytes: await makePdf(2),
    });
    documentId = doc.id;
    const created = await createLink(owner.id, documentId, {
      expiresAt: null,
      passcode: null,
    });
    if (!created) throw new Error("link not created");
    linkId = created.link.id;
  });

  it("aggregates totals, page engagement, and recent views", async () => {
    const firstView = await seedView(linkId, "visitor-1", 3);
    const secondView = await seedView(linkId, "visitor-2", 2);
    await seedView(linkId, "visitor-1", 1);

    await seedPageEvent(linkId, firstView, 1, 1000);
    await seedPageEvent(linkId, secondView, 1, 3000);
    await seedPageEvent(linkId, secondView, 2, 500);

    const analytics = await getLinkAnalytics(owner.id, linkId);
    expect(analytics).not.toBeNull();
    if (!analytics) return;

    expect(analytics.link).toMatchObject({
      id: linkId,
      documentId,
      documentTitle: "Deck",
      hasPasscode: false,
    });
    expect(analytics.totals).toEqual({
      views: 3,
      uniqueVisitors: 2,
      pagesSeen: 2,
    });
    expect(analytics.pages).toEqual([
      { pageNumber: 1, views: 2, averageDurationMs: 2000 },
      { pageNumber: 2, views: 1, averageDurationMs: 500 },
    ]);
    expect(analytics.recentViews).toHaveLength(3);
    const timestamps = analytics.recentViews.map((view) =>
      new Date(view.viewedAt).getTime(),
    );
    expect(timestamps[0]).toBeGreaterThanOrEqual(timestamps[1]);
    expect(timestamps[1]).toBeGreaterThanOrEqual(timestamps[2]);
  });

  it("limits recent views to the 20 newest", async () => {
    await query(
      `INSERT INTO views (link_id, visitor_id, viewed_at)
       SELECT $1, 'visitor-' || gs, now() - (gs * interval '1 minute')
       FROM generate_series(1, 25) AS gs`,
      [linkId],
    );

    const analytics = await getLinkAnalytics(owner.id, linkId);
    expect(analytics?.recentViews).toHaveLength(20);
    const timestamps = (analytics?.recentViews ?? []).map((view) =>
      new Date(view.viewedAt).getTime(),
    );
    expect(timestamps[0]).toBeGreaterThanOrEqual(timestamps[19]);
    const oldestReturned = timestamps[19];
    const twentyMinutesAgo = Date.now() - 20 * 60_000;
    expect(oldestReturned).toBeGreaterThan(twentyMinutesAgo - 60_000);
    expect(oldestReturned).toBeLessThan(twentyMinutesAgo + 60_000);
  });

  it("returns zero totals and empty arrays when there are no views", async () => {
    const analytics = await getLinkAnalytics(owner.id, linkId);
    expect(analytics?.totals).toEqual({
      views: 0,
      uniqueVisitors: 0,
      pagesSeen: 0,
    });
    expect(analytics?.pages).toEqual([]);
    expect(analytics?.recentViews).toEqual([]);
  });

  it("does not expose analytics to another owner", async () => {
    await expect(getLinkAnalytics(other.id, linkId)).resolves.toBeNull();
    await expect(getLinkAnalytics(owner.id, "not-a-uuid")).resolves.toBeNull();
  });
});

afterAll(async () => {
  await closeDatabase();
});
