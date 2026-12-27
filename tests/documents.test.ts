import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createSession, createUser, type User } from "@/lib/auth";
import {
  createDocument,
  deleteOwnedDocument,
  getOwnedDocument,
  listDocuments,
  MAX_PDF_BYTES,
} from "@/lib/documents";
import { query } from "@/lib/db";
import { closeDatabase, resetDatabase } from "./helpers/db";
import { cookieHeader, invoke } from "./helpers/http";
import documentsHandler from "@/pages/api/documents/index";
import { makePdf } from "./helpers/pdf";

async function makeUser(email: string): Promise<User> {
  return createUser(email, "password123");
}

async function sessionCookie(user: User): Promise<string> {
  const session = await createSession(user.id);
  return cookieHeader({ sid: session.token });
}

describe("documents", () => {
  let owner: User;
  let other: User;

  beforeEach(async () => {
    await resetDatabase();
    owner = await makeUser("owner@example.com");
    other = await makeUser("other@example.com");
  });

  it("creates a PDF helper starting with the PDF signature", async () => {
    const pdf = await makePdf(2);
    expect(pdf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });

  it("creates and lists owned document metadata without PDF bytes", async () => {
    const pdf = await makePdf(2);
    const created = await createDocument(owner.id, {
      title: "Pitch deck",
      filename: "deck.pdf",
      bytes: pdf,
    });

    expect(created).toMatchObject({
      title: "Pitch deck",
      filename: "deck.pdf",
      sizeBytes: pdf.length,
    });

    const stored = await query<{ pdf: Buffer }>(
      "SELECT pdf FROM documents WHERE id = $1",
      [created.id],
    );
    expect(stored[0].pdf.equals(pdf)).toBe(true);

    const listed = await listDocuments(owner.id);
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ id: created.id, title: "Pitch deck" });
    expect(listed[0]).not.toHaveProperty("pdf");
    expect(await getOwnedDocument(owner.id, created.id)).toEqual(created);
  });

  it("rejects oversized, non-PDF, and untitled uploads", async () => {
    const valid = await makePdf(1);
    const oversized = Buffer.alloc(MAX_PDF_BYTES + 1, 0x20);
    oversized.write("%PDF-", 0, "ascii");

    await expect(
      createDocument(owner.id, {
        title: "Too big",
        filename: "big.pdf",
        bytes: oversized,
      }),
    ).rejects.toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
    await expect(
      createDocument(owner.id, {
        title: "Not a PDF",
        filename: "fake.pdf",
        bytes: Buffer.from("hello world"),
      }),
    ).rejects.toMatchObject({ code: "INVALID_PDF" });
    await expect(
      createDocument(owner.id, {
        title: "   ",
        filename: "valid.pdf",
        bytes: valid,
      }),
    ).rejects.toMatchObject({ code: "INVALID_TITLE" });
  });

  it("isolates documents between owners", async () => {
    const created = await createDocument(owner.id, {
      title: "Private",
      filename: "private.pdf",
      bytes: await makePdf(1),
    });

    await expect(getOwnedDocument(other.id, created.id)).resolves.toBeNull();
    await expect(deleteOwnedDocument(other.id, created.id)).resolves.toBe(false);
    await expect(getOwnedDocument(owner.id, created.id)).resolves.not.toBeNull();
  });

  it("requires a session for the documents API", async () => {
    const result = await invoke(documentsHandler, { method: "GET" });
    expect(result.status).toBe(401);
    expect(result.body).toEqual({ error: "unauthorized" });
  });

  it("uploads PDF bytes through the API and rejects oversized bodies", async () => {
    const pdf = await makePdf(2);
    const upload = await invoke(documentsHandler, {
      method: "POST",
      query: { title: "API upload", filename: "api.pdf" },
      headers: { cookie: await sessionCookie(owner), "content-type": "application/pdf" },
      rawBody: pdf,
    });

    expect(upload.status).toBe(201);
    const body = upload.body as { document: { id: string; title: string } };
    expect(body.document.title).toBe("API upload");

    const oversized = Buffer.alloc(MAX_PDF_BYTES + 1, 0x20);
    oversized.write("%PDF-", 0, "ascii");
    const rejected = await invoke(documentsHandler, {
      method: "POST",
      query: { title: "Huge", filename: "huge.pdf" },
      headers: { cookie: await sessionCookie(owner) },
      rawBody: oversized,
    });
    expect(rejected.status).toBe(413);
    expect(rejected.body).toEqual({ error: "payload_too_large" });
  });
});

afterAll(async () => {
  await closeDatabase();
});
