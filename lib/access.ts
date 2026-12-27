import { randomUUID } from "node:crypto";
import { AppError } from "./errors";
import { query } from "./db";
import { verifySecret } from "./passwords";
import { generateToken, hashToken, isUuid } from "./tokens";
import { appendSetCookie, clearCookie, getCookie, serializeCookie } from "./http";
import type { CookieRequest, HeaderTarget } from "./http";

export const VIEW_ACCESS_COOKIE = "view_access";
export const VISITOR_COOKIE = "vid";
const ACCESS_TTL_MS = 12 * 60 * 60 * 1000;

export type ActiveLink = {
  linkId: string;
  documentId: string;
  title: string;
  filename: string;
  hasPasscode: boolean;
  expiresAt: string | null;
};

type ActiveLinkRow = {
  link_id: string;
  document_id: string;
  title: string;
  filename: string;
  has_passcode: boolean;
  expires_at: Date | null;
};

export async function getActiveLinkByToken(
  token: string,
): Promise<ActiveLink | null> {
  if (typeof token !== "string" || token.length === 0 || token.length > 200) {
    return null;
  }
  const rows = await query<ActiveLinkRow>(
    `SELECT l.id AS link_id,
            d.id AS document_id,
            d.title,
            d.filename,
            (l.passcode_hash IS NOT NULL) AS has_passcode,
            l.expires_at
     FROM links l
     JOIN documents d ON d.id = l.document_id
     WHERE l.token_hash = $1
       AND l.revoked_at IS NULL
       AND (l.expires_at IS NULL OR l.expires_at > now())`,
    [hashToken(token)],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    linkId: row.link_id,
    documentId: row.document_id,
    title: row.title,
    filename: row.filename,
    hasPasscode: row.has_passcode,
    expiresAt: row.expires_at ? row.expires_at.toISOString() : null,
  };
}

export async function createLinkAccess(
  linkId: string,
): Promise<{ token: string; expiresAt: Date }> {
  const token = generateToken();
  const expiresAt = new Date(Date.now() + ACCESS_TTL_MS);
  await query(
    `INSERT INTO link_access (link_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [linkId, hashToken(token), expiresAt],
  );
  return { token, expiresAt };
}

export async function unlockLink(
  linkId: string,
  passcode: unknown,
): Promise<{ accessToken: string; expiresAt: Date } | null> {
  if (typeof passcode !== "string" || passcode.length === 0) return null;
  if (!isUuid(linkId)) return null;

  const rows = await query<{ passcode_hash: string | null }>(
    `SELECT passcode_hash
     FROM links
     WHERE id = $1
       AND revoked_at IS NULL
       AND (expires_at IS NULL OR expires_at > now())`,
    [linkId],
  );
  const row = rows[0];
  if (!row || !row.passcode_hash) return null;

  const valid = await verifySecret(passcode, row.passcode_hash);
  if (!valid) return null;

  const access = await createLinkAccess(linkId);
  return { accessToken: access.token, expiresAt: access.expiresAt };
}

export async function hasLinkAccess(
  req: CookieRequest,
  linkId: string,
): Promise<boolean> {
  const raw = getCookie(req, VIEW_ACCESS_COOKIE);
  if (!raw) return false;
  const separator = raw.indexOf(":");
  if (separator <= 0) return false;
  const encodedLinkId = raw.slice(0, separator);
  const token = raw.slice(separator + 1);
  if (encodedLinkId !== linkId || token.length === 0) return false;

  const rows = await query<{ id: string }>(
    `SELECT id FROM link_access
     WHERE link_id = $1 AND token_hash = $2 AND expires_at > now()
     LIMIT 1`,
    [linkId, hashToken(token)],
  );
  return rows.length > 0;
}

export function serializeViewAccessCookie(
  linkId: string,
  token: string,
  expiresAt: Date,
): string {
  return serializeCookie({
    name: VIEW_ACCESS_COOKIE,
    value: `${linkId}:${token}`,
    expires: expiresAt,
    maxAgeSeconds: Math.max(
      0,
      Math.floor((expiresAt.getTime() - Date.now()) / 1000),
    ),
  });
}

export function serializeClearViewAccessCookie(): string {
  return clearCookie(VIEW_ACCESS_COOKIE);
}

export function serializeVisitorCookie(visitorId: string): string {
  return serializeCookie({
    name: VISITOR_COOKIE,
    value: visitorId,
    maxAgeSeconds: 365 * 24 * 60 * 60,
  });
}

export function getOrCreateVisitorId(
  req: CookieRequest,
  res: HeaderTarget,
): string {
  const existing = getCookie(req, VISITOR_COOKIE);
  if (existing && isUuid(existing)) return existing;
  const visitorId = randomUUID();
  appendSetCookie(res, serializeVisitorCookie(visitorId));
  return visitorId;
}

export async function recordView(
  linkId: string,
  visitorId: string,
): Promise<{ viewId: string }> {
  if (!isUuid(linkId)) throw new AppError("NOT_FOUND");
  const rows = await query<{ id: string }>(
    `INSERT INTO views (link_id, visitor_id)
     VALUES ($1, $2)
     RETURNING id`,
    [linkId, visitorId],
  );
  return { viewId: rows[0].id };
}
