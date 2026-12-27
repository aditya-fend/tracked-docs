import { AppError } from "./errors";
import { query } from "./db";
import { getActiveLinkByToken, hasLinkAccess } from "./access";
import type { CookieRequest } from "./http";
import { isUuid } from "./tokens";

export type PageEventInput = {
  token: string;
  viewId: unknown;
  pageNumber: unknown;
  durationMs: unknown;
  req: CookieRequest;
};

export async function recordPageEvent(input: PageEventInput): Promise<boolean> {
  const active = await getActiveLinkByToken(input.token);
  if (!active) {
    throw new AppError("NOT_FOUND");
  }

  if (active.hasPasscode && !(await hasLinkAccess(input.req, active.linkId))) {
    throw new AppError("PASSCODE_REQUIRED");
  }

  const { viewId, pageNumber, durationMs } = input;
  const validPage =
    typeof pageNumber === "number" &&
    Number.isInteger(pageNumber) &&
    pageNumber >= 1 &&
    pageNumber <= 1000;
  const validDuration =
    typeof durationMs === "number" &&
    Number.isInteger(durationMs) &&
    durationMs >= 0 &&
    durationMs <= 3_600_000;

  if (!isUuid(viewId) || !validPage || !validDuration) {
    throw new AppError("INVALID_EVENT");
  }

  const viewRows = await query<{ id: string }>(
    `SELECT id FROM views WHERE id = $1 AND link_id = $2`,
    [viewId, active.linkId],
  );
  if (viewRows.length === 0) {
    throw new AppError("NOT_FOUND");
  }

  await query(
    `INSERT INTO page_events (view_id, link_id, page_number, duration_ms)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (view_id, page_number)
     DO UPDATE SET duration_ms = GREATEST(page_events.duration_ms, EXCLUDED.duration_ms)`,
    [viewId, active.linkId, pageNumber, durationMs],
  );

  return true;
}
