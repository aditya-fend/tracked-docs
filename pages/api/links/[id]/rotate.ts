import type { NextApiRequest, NextApiResponse } from "next";
import { requireUser } from "@/lib/auth";
import { rotateLink, buildViewerPath } from "@/lib/links";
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
    const rotated = await rotateLink(user.id, id);
    if (!rotated) {
      return res.status(404).json({ error: "not_found" });
    }
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({
      link: rotated.link,
      token: rotated.token,
      path: buildViewerPath(rotated.token),
    });
  } catch (error) {
    return sendError(res, error);
  }
}
