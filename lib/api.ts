import type { NextApiResponse } from "next";
import { AppError } from "./errors";

export function sendError(
  res: NextApiResponse,
  error: unknown,
  statusMap: Record<string, number> = {},
): void {
  if (error instanceof AppError) {
    const status = statusMap[error.code] ?? 400;
    res.status(status).json({ error: error.code.toLowerCase() });
    return;
  }
  console.error(error);
  res.status(500).json({ error: "internal_error" });
}

export function getQueryString(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : Array.isArray(value) ? value[0] ?? "" : "";
}
