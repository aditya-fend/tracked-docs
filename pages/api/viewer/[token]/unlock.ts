import type { NextApiRequest, NextApiResponse } from "next";
import { getActiveLinkByToken, serializeViewAccessCookie, unlockLink } from "@/lib/access";
import { appendSetCookie, methodNotAllowed, readJsonObject, setSecurityHeaders } from "@/lib/http";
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
    const active = await getActiveLinkByToken(token);
    if (!active) {
      return res.status(404).json({ error: "not_found" });
    }
    if (!active.hasPasscode) {
      return res.status(400).json({ error: "no_passcode" });
    }

    const body = await readJsonObject(req);
    const unlocked = await unlockLink(active.linkId, body.passcode);
    if (!unlocked) {
      return res.status(401).json({ error: "invalid_passcode" });
    }

    appendSetCookie(
      res,
      serializeViewAccessCookie(
        active.linkId,
        unlocked.accessToken,
        unlocked.expiresAt,
      ),
    );
    return res.status(200).json({ ok: true });
  } catch (error) {
    return sendError(res, error, { INVALID_JSON: 400, PAYLOAD_TOO_LARGE: 413 });
  }
}
