import type { NextApiRequest, NextApiResponse } from "next";
import { requireUser } from "@/lib/auth";
import { revokeLink } from "@/lib/links";
import { methodNotAllowed } from "@/lib/http";
import { getQueryString, sendError } from "@/lib/api";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const user = await requireUser(req, res);
  if (!user) return;

  if (req.method !== "POST") {
    return methodNotAllowed(res, ["POST"]);
  }

  try {
    const id = getQueryString(req.query.id);
    const revoked = await revokeLink(user.id, id);
    if (!revoked) {
      return res.status(404).json({ error: "not_found" });
    }
    return res.status(200).json({ ok: true });
  } catch (error) {
    return sendError(res, error);
  }
}
