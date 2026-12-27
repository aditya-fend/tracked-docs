import type { NextApiRequest, NextApiResponse } from "next";
import { createSession, setSessionCookie, verifyLogin } from "@/lib/auth";
import { readJsonObject, methodNotAllowed } from "@/lib/http";
import { sendError } from "@/lib/api";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "POST") {
    return methodNotAllowed(res, ["POST"]);
  }

  try {
    const body = await readJsonObject(req);
    const user = await verifyLogin(body.email, body.password);
    if (!user) {
      return res.status(401).json({ error: "invalid_credentials" });
    }
    const session = await createSession(user.id);
    setSessionCookie(res, session.token, session.expiresAt);
    return res.status(200).json({ user });
  } catch (error) {
    return sendError(res, error, {
      INVALID_JSON: 400,
      PAYLOAD_TOO_LARGE: 413,
    });
  }
}
