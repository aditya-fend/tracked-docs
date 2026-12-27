import net from "node:net";
import { Pool, type QueryResultRow } from "pg";

// Neon in another region can take longer than Node's 250ms default per address.
if (typeof net.setDefaultAutoSelectFamilyAttemptTimeout === "function") {
  net.setDefaultAutoSelectFamilyAttemptTimeout(3000);
}

declare global {
  // eslint-disable-next-line no-var
  var __trackedDocsPool: Pool | undefined;
}

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }
  return new Pool({ connectionString, allowExitOnIdle: true });
}

export const pool = globalThis.__trackedDocsPool ?? createPool();

if (process.env.NODE_ENV !== "production") {
  globalThis.__trackedDocsPool = pool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[],
): Promise<T[]> {
  const result = await pool.query<T>(text, params);
  return result.rows;
}
