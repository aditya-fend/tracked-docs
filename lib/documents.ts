import { AppError } from "./errors";
import { query } from "./db";
import { isUuid } from "./tokens";
import { sanitizeFilename, validateTitle } from "./validation";

export const MAX_PDF_BYTES = 3 * 1024 * 1024;

export type DocumentMeta = {
  id: string;
  title: string;
  filename: string;
  sizeBytes: number;
  createdAt: string;
};

type DocumentRow = {
  id: string;
  title: string;
  filename: string;
  size_bytes: number;
  created_at: Date;
};

function toMeta(row: DocumentRow): DocumentMeta {
  return {
    id: row.id,
    title: row.title,
    filename: row.filename,
    sizeBytes: row.size_bytes,
    createdAt: row.created_at.toISOString(),
  };
}

export async function createDocument(
  ownerId: string,
  input: { title: unknown; filename: unknown; bytes: Buffer },
): Promise<DocumentMeta> {
  const title = validateTitle(input.title);
  const filename = sanitizeFilename(input.filename);
  const { bytes } = input;

  if (bytes.length === 0 || bytes.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new AppError("INVALID_PDF");
  }
  if (bytes.length > MAX_PDF_BYTES) {
    throw new AppError("PAYLOAD_TOO_LARGE");
  }

  const rows = await query<DocumentRow>(
    `INSERT INTO documents (owner_id, title, filename, size_bytes, pdf)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, title, filename, size_bytes, created_at`,
    [ownerId, title, filename, bytes.length, bytes],
  );
  return toMeta(rows[0]);
}

export async function listDocuments(
  ownerId: string,
): Promise<DocumentMeta[]> {
  const rows = await query<DocumentRow>(
    `SELECT id, title, filename, size_bytes, created_at
     FROM documents
     WHERE owner_id = $1
     ORDER BY created_at DESC`,
    [ownerId],
  );
  return rows.map(toMeta);
}

export async function getOwnedDocument(
  ownerId: string,
  documentId: string,
): Promise<DocumentMeta | null> {
  if (!isUuid(documentId)) return null;
  const rows = await query<DocumentRow>(
    `SELECT id, title, filename, size_bytes, created_at
     FROM documents
     WHERE id = $1 AND owner_id = $2`,
    [documentId, ownerId],
  );
  return rows[0] ? toMeta(rows[0]) : null;
}

export async function deleteOwnedDocument(
  ownerId: string,
  documentId: string,
): Promise<boolean> {
  if (!isUuid(documentId)) return false;
  const rows = await query<{ id: string }>(
    `DELETE FROM documents
     WHERE id = $1 AND owner_id = $2
     RETURNING id`,
    [documentId, ownerId],
  );
  return rows.length > 0;
}

export async function getDocumentPdf(
  documentId: string,
): Promise<{ filename: string; pdf: Buffer } | null> {
  if (!isUuid(documentId)) return null;
  const rows = await query<{ filename: string; pdf: Buffer }>(
    `SELECT filename, pdf FROM documents WHERE id = $1`,
    [documentId],
  );
  return rows[0] ?? null;
}
