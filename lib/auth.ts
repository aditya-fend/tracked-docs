import type { NextApiRequest, NextApiResponse } from "next";
import { hashSecret, verifySecret } from "./passwords";
import { generateToken, hashToken } from "./tokens";
import { normalizeEmail, validatePassword } from "./validation";
import { AppError, isPgUniqueViolation } from "./errors";
import { appendSetCookie, clearCookie, getCookie, serializeCookie } from "./http";
import type { CookieRequest, HeaderTarget } from "./http";
import { query } from "./db";

export type User = { id: string; email: string };

export const SESSION_COOKIE = "sid";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

type UserRow = { id: string; email: string };
type SessionJoinRow = { id: string; email: string };

export async function createUser(
  emailInput: unknown,
  passwordInput: unknown,
): Promise<User> {
  const email = normalizeEmail(emailInput);
  const password = validatePassword(passwordInput);
  const passwordHash = await hashSecret(password);

  try {
    const rows = await query<UserRow>(
      `INSERT INTO users (email, password_hash)
       VALUES ($1, $2)
       RETURNING id, email`,
      [email, passwordHash],
    );
    return rows[0];
  } catch (error) {
    if (isPgUniqueViolation(error)) {
      throw new AppError("EMAIL_TAKEN");
    }
    throw error;
  }
}

export async function verifyLogin(
  emailInput: unknown,
  passwordInput: unknown,
): Promise<User | null> {
  let email: string;
  try {
    email = normalizeEmail(emailInput);
  } catch {
    return null;
  }
  if (typeof passwordInput !== "string" || passwordInput.length === 0) {
    return null;
  }

  const rows = await query<{ id: string; email: string; password_hash: string }>(
    `SELECT id, email, password_hash FROM users WHERE email = $1`,
    [email],
  );
  const row = rows[0];
  if (!row) return null;

  const valid = await verifySecret(passwordInput, row.password_hash);
  if (!valid) return null;

  return { id: row.id, email: row.email };
}

export async function createSession(
  userId: string,
): Promise<{ token: string; expiresAt: Date }> {
  const token = generateToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await query(
    `INSERT INTO sessions (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [userId, hashToken(token), expiresAt],
  );
  return { token, expiresAt };
}

export async function getAuthenticatedUser(
  req: CookieRequest,
): Promise<User | null> {
  const token = getCookie(req, SESSION_COOKIE);
  if (!token) return null;

  const rows = await query<SessionJoinRow>(
    `SELECT u.id, u.email
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now()
     LIMIT 1`,
    [hashToken(token)],
  );
  return rows[0] ?? null;
}

export async function requireUser(
  req: NextApiRequest,
  res: NextApiResponse,
): Promise<User | null> {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: "unauthorized" });
    return null;
  }
  return user;
}

export function serializeSessionCookie(token: string, expiresAt: Date): string {
  return serializeCookie({
    name: SESSION_COOKIE,
    value: token,
    expires: expiresAt,
    maxAgeSeconds: Math.max(
      0,
      Math.floor((expiresAt.getTime() - Date.now()) / 1000),
    ),
  });
}

export function serializeClearSessionCookie(): string {
  return clearCookie(SESSION_COOKIE);
}

export function setSessionCookie(
  res: HeaderTarget,
  token: string,
  expiresAt: Date,
): void {
  appendSetCookie(res, serializeSessionCookie(token, expiresAt));
}
