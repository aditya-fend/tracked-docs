import type { NextApiRequest, NextApiResponse } from "next";
import { requireUser } from "@/lib/auth";
import { createLink, listLinksForDocument } from "@/lib/links";
import { methodNotAllowed, readJsonObject } from "@/lib/http";
import { getQueryString, sendError } from "@/lib/api";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const user = await requireUser(req, res);
  if (!user) return;

  const documentId = getQueryString(req.query.id);

  if (req.method === "GET") {
    try {
      const links = await listLinksForDocument(user.id, documentId);
      if (links === null) {
        return res.status(404).json({ error: "not_found" });
      }
      return res.status(200).json({ links });
    } catch (error) {
      return sendError(res, error);
    }
  }

  if (req.method === "POST") {
    try {
      const body = await readJsonObject(req);
      const expiresAt =
        body.expiresAt === undefined ||
        body.expiresAt === null ||
        body.expiresAt === ""
          ? null
          : body.expiresAt;
      const passcode =
        body.passcode === undefined ||
        body.passcode === null ||
        body.passcode === ""
          ? null
          : body.passcode;

      const created = await createLink(user.id, documentId, {
        expiresAt,
        passcode,
      });
      if (!created) {
        return res.status(404).json({ error: "not_found" });
      }
      res.setHeader("Cache-Control", "no-store");
      return res.status(201).json({
        link: created.link,
        token: created.token,
        path: `/v/${created.token}`,
      });
    } catch (error) {
      return sendError(res, error, {
        INVALID_EXPIRY: 400,
        INVALID_PASSCODE: 400,
        INVALID_JSON: 400,
        PAYLOAD_TOO_LARGE: 413,
      });
    }
  }

  return methodNotAllowed(res, ["GET", "POST"]);
}
