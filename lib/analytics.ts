import { query } from "./db";
import { isUuid } from "./tokens";

export type LinkAnalytics = {
  link: {
    id: string;
    documentId: string;
    documentTitle: string;
    createdAt: string;
    expiresAt: string | null;
    revokedAt: string | null;
    hasPasscode: boolean;
  };
  totals: {
    views: number;
    uniqueVisitors: number;
    pagesSeen: number;
  };
  pages: Array<{
    pageNumber: number;
    views: number;
    averageDurationMs: number;
  }>;
  recentViews: Array<{ viewedAt: string }>;
};

type LinkInfoRow = {
  id: string;
  document_id: string;
  document_title: string;
  created_at: Date;
  expires_at: Date | null;
  revoked_at: Date | null;
  has_passcode: boolean;
};

export async function getLinkAnalytics(
  ownerId: string,
  linkId: string,
): Promise<LinkAnalytics | null> {
  if (!isUuid(linkId)) return null;

  const linkRows = await query<LinkInfoRow>(
    `SELECT l.id,
            l.document_id,
            d.title AS document_title,
            l.created_at,
            l.expires_at,
            l.revoked_at,
            (l.passcode_hash IS NOT NULL) AS has_passcode
     FROM links l
     JOIN documents d ON d.id = l.document_id
     WHERE l.id = $1 AND d.owner_id = $2`,
    [linkId, ownerId],
  );
  const link = linkRows[0];
  if (!link) return null;

  const totalsRows = await query<{
    views: number;
    unique_visitors: number;
  }>(
    `SELECT COUNT(*)::int AS views,
            COUNT(DISTINCT visitor_id)::int AS unique_visitors
     FROM views
     WHERE link_id = $1`,
    [linkId],
  );

  const pagesSeenRows = await query<{ pages_seen: number }>(
    `SELECT COUNT(DISTINCT page_number)::int AS pages_seen
     FROM page_events
     WHERE link_id = $1`,
    [linkId],
  );

  const pageRows = await query<{
    page_number: number;
    views: number;
    average_duration_ms: number;
  }>(
    `SELECT page_number,
            COUNT(*)::int AS views,
            COALESCE(ROUND(AVG(duration_ms))::int, 0) AS average_duration_ms
     FROM page_events
     WHERE link_id = $1
     GROUP BY page_number
     ORDER BY page_number ASC`,
    [linkId],
  );

  const recentRows = await query<{ viewed_at: Date }>(
    `SELECT viewed_at
     FROM views
     WHERE link_id = $1
     ORDER BY viewed_at DESC
     LIMIT 20`,
    [linkId],
  );

  return {
    link: {
      id: link.id,
      documentId: link.document_id,
      documentTitle: link.document_title,
      createdAt: link.created_at.toISOString(),
      expiresAt: link.expires_at ? link.expires_at.toISOString() : null,
      revokedAt: link.revoked_at ? link.revoked_at.toISOString() : null,
      hasPasscode: link.has_passcode,
    },
    totals: {
      views: totalsRows[0]?.views ?? 0,
      uniqueVisitors: totalsRows[0]?.unique_visitors ?? 0,
      pagesSeen: pagesSeenRows[0]?.pages_seen ?? 0,
    },
    pages: pageRows.map((row) => ({
      pageNumber: row.page_number,
      views: row.views,
      averageDurationMs: row.average_duration_ms,
    })),
    recentViews: recentRows.map((row) => ({
      viewedAt: row.viewed_at.toISOString(),
    })),
  };
}
