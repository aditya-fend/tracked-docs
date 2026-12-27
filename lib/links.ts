import { AppError } from "./errors";
import { pool, query } from "./db";
import { hashSecret } from "./passwords";
import { generateToken, hashToken, isUuid } from "./tokens";

export type LinkStatus = "active" | "expired" | "revoked";

export type LinkMeta = {
  id: string;
  documentId: string;
  hasPasscode: boolean;
  expiresAt: string | null;
  revokedAt: string | null;
  status: LinkStatus;
  createdAt: string;
};

type LinkRow = {
  id: string;
  document_id: string;
  has_passcode: boolean;
  expires_at: Date | null;
  revoked_at: Date | null;
  created_at: Date;
};

function toLinkMeta(row: LinkRow): LinkMeta {
  const now = Date.now();
  const status: LinkStatus = row.revoked_at
    ? "revoked"
    : row.expires_at && row.expires_at.getTime() <= now
      ? "expired"
      : "active";

  return {
    id: row.id,
    documentId: row.document_id,
    hasPasscode: row.has_passcode,
    expiresAt: row.expires_at ? row.expires_at.toISOString() : null,
    revokedAt: row.revoked_at ? row.revoked_at.toISOString() : null,
    status,
    createdAt: row.created_at.toISOString(),
  };
}

export function buildViewerPath(token: string): string {
  return `/v/${token}`;
}

export async function createLink(
  ownerId: string,
  documentId: string,
  input: { expiresAt: unknown; passcode: unknown },
): Promise<{ link: LinkMeta; token: string } | null> {
  if (!isUuid(documentId)) return null;

  const owned = await query<{ id: string }>(
    `SELECT id FROM documents WHERE id = $1 AND owner_id = $2`,
    [documentId, ownerId],
  );
  if (owned.length === 0) return null;

  let expiresAt: Date | null = null;
  if (input.expiresAt !== null && input.expiresAt !== undefined) {
    if (typeof input.expiresAt !== "string" && !(input.expiresAt instanceof Date)) {
      throw new AppError("INVALID_EXPIRY");
    }
    expiresAt = new Date(input.expiresAt);
    if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
      throw new AppError("INVALID_EXPIRY");
    }
  }

  let passcodeHash: string | null = null;
  if (input.passcode !== null && input.passcode !== undefined && input.passcode !== "") {
    if (
      typeof input.passcode !== "string" ||
      input.passcode.length < 4 ||
      input.passcode.length > 32
    ) {
      throw new AppError("INVALID_PASSCODE");
    }
    passcodeHash = await hashSecret(input.passcode);
  }

  const token = generateToken();
  const rows = await query<LinkRow>(
    `INSERT INTO links (document_id, token_hash, passcode_hash, expires_at)
     VALUES ($1, $2, $3, $4)
     RETURNING id, document_id, (passcode_hash IS NOT NULL) AS has_passcode,
               expires_at, revoked_at, created_at`,
    [documentId, hashToken(token), passcodeHash, expiresAt],
  );

  return { link: toLinkMeta(rows[0]), token };
}

export async function listLinksForDocument(
  ownerId: string,
  documentId: string,
): Promise<LinkMeta[] | null> {
  if (!isUuid(documentId)) return null;

  const owned = await query<{ id: string }>(
    `SELECT id FROM documents WHERE id = $1 AND owner_id = $2`,
    [documentId, ownerId],
  );
  if (owned.length === 0) return null;

  const rows = await query<LinkRow>(
    `SELECT l.id, l.document_id, (l.passcode_hash IS NOT NULL) AS has_passcode,
            l.expires_at, l.revoked_at, l.created_at
     FROM links l
     WHERE l.document_id = $1
     ORDER BY l.created_at DESC`,
    [documentId],
  );
  return rows.map(toLinkMeta);
}

export async function revokeLink(
  ownerId: string,
  linkId: string,
): Promise<boolean> {
  if (!isUuid(linkId)) return false;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const updated = await client.query<{ id: string }>(
      `UPDATE links l
       SET revoked_at = now()
       FROM documents d
       WHERE l.document_id = d.id
         AND l.id = $1
         AND d.owner_id = $2
         AND l.revoked_at IS NULL
       RETURNING l.id`,
      [linkId, ownerId],
    );
    if (updated.rowCount === 0) {
      await client.query("ROLLBACK");
      return false;
    }
    await client.query(`DELETE FROM link_access WHERE link_id = $1`, [linkId]);
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function rotateLink(
  ownerId: string,
  linkId: string,
): Promise<{ link: LinkMeta; token: string } | null> {
  if (!isUuid(linkId)) return null;
  const token = generateToken();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const target = await client.query<{ id: string }>(
      `SELECT l.id
       FROM links l
       JOIN documents d ON d.id = l.document_id
       WHERE l.id = $1
         AND d.owner_id = $2
         AND l.revoked_at IS NULL
         AND (l.expires_at IS NULL OR l.expires_at > now())
       FOR UPDATE OF l`,
      [linkId, ownerId],
    );
    if (target.rowCount === 0) {
      await client.query("ROLLBACK");
      return null;
    }
    const updated = await client.query<LinkRow>(
      `UPDATE links
       SET token_hash = $1
       WHERE id = $2
       RETURNING id, document_id, (passcode_hash IS NOT NULL) AS has_passcode,
                 expires_at, revoked_at, created_at`,
      [hashToken(token), linkId],
    );
    await client.query(`DELETE FROM link_access WHERE link_id = $1`, [linkId]);
    await client.query("COMMIT");
    return { link: toLinkMeta(updated.rows[0]), token };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
