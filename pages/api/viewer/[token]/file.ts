import type { NextApiRequest, NextApiResponse } from "next";
import { getActiveLinkByToken, hasLinkAccess } from "@/lib/access";
import { getDocumentPdf } from "@/lib/documents";
import { methodNotAllowed, setSecurityHeaders } from "@/lib/http";
import { getQueryString, sendError } from "@/lib/api";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  setSecurityHeaders(res);
  if (req.method !== "GET") {
    return methodNotAllowed(res, ["GET"]);
  }

  try {
    const token = getQueryString(req.query.token);
    const active = await getActiveLinkByToken(token);
    if (!active) {
      return res.status(404).json({ error: "not_found" });
    }
    if (active.hasPasscode && !(await hasLinkAccess(req, active.linkId))) {
      return res.status(403).json({ error: "passcode_required" });
    }

    const document = await getDocumentPdf(active.documentId);
    if (!document) {
      return res.status(404).json({ error: "not_found" });
    }

    const safeFilename = document.filename.replace(/[\\"\r\n]/g, "_");
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${safeFilename}"`);
    res.setHeader("Content-Length", String(document.pdf.length));
    return res.status(200).send(document.pdf);
  } catch (error) {
    return sendError(res, error);
  }
}
