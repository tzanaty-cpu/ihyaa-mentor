import postgres from "postgres";

/**
 * Every e2e sign-in comes from the same local IP, so repeated runs would hit
 * the hourly sign-in rate limit. Start each run with fresh counters.
 * Refuses anything but a local database.
 */
export default async function globalSetup() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required for e2e tests");
  const host = new URL(url).hostname;
  if (!["localhost", "127.0.0.1"].includes(host)) throw new Error(`Refusing to reset rate limits on ${host}`);
  const sql = postgres(url, { max: 1 });
  try {
    await sql`delete from rate_limits`;
  } finally {
    await sql.end();
  }
}
