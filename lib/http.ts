import type { NextApiRequest, NextApiResponse } from "next";
import { parseCookie, stringifySetCookie } from "cookie";
import { AppError } from "./errors";

export type CookieRequest = { headers: { cookie?: string } };

export type HeaderTarget = {
  getHeader(name: string): number | string | string[] | undefined;
  setHeader(
    name: string,
    value: number | string | readonly string[],
  ): unknown;
};

export function getCookie(
  req: { headers: { cookie?: string } },
  name: string,
): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  return parseCookie(header)[name];
}

export function appendSetCookie(res: HeaderTarget, cookie: string): void {
  const existing = res.getHeader("Set-Cookie");
  const next: string[] = Array.isArray(existing)
    ? [...existing]
    : typeof existing === "string"
      ? [existing]
      : [];
  next.push(cookie);
  res.setHeader("Set-Cookie", next);
}

export function serializeCookie(options: {
  name: string;
  value: string;
  maxAgeSeconds?: number;
  expires?: Date;
}): string {
  return stringifySetCookie({
    name: options.name,
    value: options.value,
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    ...(options.maxAgeSeconds !== undefined
      ? { maxAge: options.maxAgeSeconds }
      : {}),
    ...(options.expires ? { expires: options.expires } : {}),
  });
}

export function clearCookie(name: string): string {
  return stringifySetCookie({
    name,
    value: "",
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 0,
    expires: new Date(0),
  });
}

export function setSecurityHeaders(res: HeaderTarget): void {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Robots-Tag", "noindex");
  res.setHeader("X-Content-Type-Options", "nosniff");
}

export async function readJsonBody(req: NextApiRequest): Promise<unknown> {
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body);
    } catch {
      throw new AppError("INVALID_JSON");
    }
  }
  if (req.body !== undefined) {
    return req.body;
  }
  const chunks: Buffer[] = [];
  let total = 0;
  const maxBytes = 64 * 1024;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > maxBytes) {
      throw new AppError("PAYLOAD_TOO_LARGE");
    }
    chunks.push(buffer);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (raw.length === 0) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new AppError("INVALID_JSON");
  }
}

export async function readJsonObject(
  req: NextApiRequest,
): Promise<Record<string, unknown>> {
  const value = await readJsonBody(req);
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new AppError("INVALID_JSON");
  }
  return value as Record<string, unknown>;
}

export async function readBodyWithLimit(
  req: NextApiRequest,
  limitBytes: number,
): Promise<Buffer> {
  const contentLength = Number(req.headers["content-length"] ?? NaN);
  if (Number.isFinite(contentLength) && contentLength > limitBytes) {
    throw new AppError("PAYLOAD_TOO_LARGE");
  }

  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > limitBytes) {
      throw new AppError("PAYLOAD_TOO_LARGE");
    }
    chunks.push(buffer);
  }

  return Buffer.concat(chunks);
}

export function methodNotAllowed(res: NextApiResponse, allowed: string[]): void {
  res.setHeader("Allow", allowed.join(", "));
  res.status(405).json({ error: "method_not_allowed" });
}
