import type { NextApiRequest, NextApiResponse } from "next";
import { requireUser } from "@/lib/auth";
import { createDocument, listDocuments, MAX_PDF_BYTES } from "@/lib/documents";
import { methodNotAllowed, readBodyWithLimit } from "@/lib/http";
import { getQueryString, sendError } from "@/lib/api";

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const user = await requireUser(req, res);
  if (!user) return;

  if (req.method === "GET") {
    try {
      const documents = await listDocuments(user.id);
      return res.status(200).json({ documents });
    } catch (error) {
      return sendError(res, error);
    }
  }

  if (req.method === "POST") {
    try {
      const bytes = await readBodyWithLimit(req, MAX_PDF_BYTES);
      const title = getQueryString(req.query.title);
      const filename = getQueryString(req.query.filename);
      const document = await createDocument(user.id, { title, filename, bytes });
      return res.status(201).json({ document });
    } catch (error) {
      return sendError(res, error, {
        PAYLOAD_TOO_LARGE: 413,
        INVALID_PDF: 400,
        INVALID_TITLE: 400,
      });
    }
  }

  return methodNotAllowed(res, ["GET", "POST"]);
}
