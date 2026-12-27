import { existsSync, readFileSync } from "node:fs";

function parseEnvFile(path: string): Record<string, string> {
  if (!existsSync(path)) return {};
  const values: Record<string, string> = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;
    const key = trimmed.slice(0, separator).trim();
    const value = trimmed.slice(separator + 1).trim();
    values[key] = value;
  }
  return values;
}

const fileValues = parseEnvFile(".env.local");

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  fileValues.TEST_DATABASE_URL ??
  "postgres://postgres:postgres@localhost:5432/tracked_docs_test";
