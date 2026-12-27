import { pool } from "@/lib/db";

export async function resetDatabase(): Promise<void> {
  await pool.query(
    `TRUNCATE TABLE page_events, views, link_access, links, documents, sessions, users RESTART IDENTITY CASCADE`,
  );
}

export async function closeDatabase(): Promise<void> {
  await pool.end();
}
