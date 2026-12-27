import type { NextApiRequest, NextApiResponse } from "next";
import { recordPageEvent } from "@/lib/events";
import { methodNotAllowed, readJsonObject, setSecurityHeaders } from "@/lib/http";
import { getQueryString, sendError } from "@/lib/api";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  setSecurityHeaders(res);
  if (req.method !== "POST") {
    return methodNotAllowed(res, ["POST"]);
  }

  try {
    const token = getQueryString(req.query.token);
    const body = await readJsonObject(req);
    await recordPageEvent({
      token,
      viewId: body.viewId,
      pageNumber: body.pageNumber,
      durationMs: body.durationMs,
      req,
    });
    res.status(204).end();
  } catch (error) {
    sendError(res, error, {
      NOT_FOUND: 404,
      PASSCODE_REQUIRED: 403,
      INVALID_EVENT: 400,
      INVALID_JSON: 400,
      PAYLOAD_TOO_LARGE: 413,
    });
  }
}
