import type { NextApiRequest, NextApiResponse } from "next";
import { SESSION_COOKIE, serializeClearSessionCookie } from "@/lib/auth";
import { appendSetCookie, getCookie, methodNotAllowed } from "@/lib/http";
import { query } from "@/lib/db";
import { hashToken } from "@/lib/tokens";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "POST") {
    return methodNotAllowed(res, ["POST"]);
  }

  const token = getCookie(req, SESSION_COOKIE);
  if (token) {
    await query(`DELETE FROM sessions WHERE token_hash = $1`, [hashToken(token)]);
  }
  appendSetCookie(res, serializeClearSessionCookie());
  return res.status(200).json({ ok: true });
}
