import { AppError } from "./errors";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(value: unknown): string {
  if (typeof value !== "string") {
    throw new AppError("INVALID_EMAIL");
  }
  const email = value.trim().toLowerCase();
  if (email.length === 0 || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    throw new AppError("INVALID_EMAIL");
  }
  return email;
}

export function validatePassword(value: unknown): string {
  if (typeof value !== "string" || value.length < 8 || value.length > 200) {
    throw new AppError("INVALID_PASSWORD");
  }
  return value;
}

export function validateTitle(value: unknown): string {
  if (typeof value !== "string") {
    throw new AppError("INVALID_TITLE");
  }
  const title = value.trim();
  if (title.length === 0 || title.length > 200) {
    throw new AppError("INVALID_TITLE");
  }
  return title;
}

export function sanitizeFilename(value: unknown): string {
  if (typeof value !== "string") return "document.pdf";
  const cleaned = value
    .replace(/[\\"\r\n]/g, "_")
    .replace(/[/\\]/g, "_")
    .trim()
    .slice(0, 200);
  return cleaned.length > 0 ? cleaned : "document.pdf";
}
