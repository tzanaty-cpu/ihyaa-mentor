import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import { rateLimits } from "@/server/db/schema";

/**
 * Fixed-window counter in Postgres: works across serverless instances
 * without another service. Returns true while the caller is under `limit`.
 */
export async function consumeRateLimit(key: string, limit: number, windowSeconds: number, now = new Date()): Promise<boolean> {
  const windowStart = new Date(Math.floor(now.getTime() / (windowSeconds * 1000)) * windowSeconds * 1000);
  const [row] = await db()
    .insert(rateLimits)
    .values({ key, windowStart, count: 1 })
    .onConflictDoUpdate({ target: [rateLimits.key, rateLimits.windowStart], set: { count: sql`${rateLimits.count} + 1` } })
    .returning({ count: rateLimits.count });
  return (row?.count ?? 1) <= limit;
}

export async function pruneRateLimits(olderThan: Date): Promise<void> {
  await db().delete(rateLimits).where(sql`${rateLimits.windowStart} < ${olderThan}`);
}
