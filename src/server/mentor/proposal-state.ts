import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/server/db/client";
import { commitments, reminders } from "@/server/db/schema";

type State = "proposed" | "active" | "declined";

/** Current state of proposal rows (commitments or reminders), by id. */
export async function proposalStates(userId: string, ids: string[]): Promise<Map<string, State>> {
  const map = new Map<string, State>();
  if (ids.length === 0) return map;
  const cs = await db()
    .select({ id: commitments.id, state: commitments.state })
    .from(commitments)
    .where(and(eq(commitments.userId, userId), inArray(commitments.id, ids)));
  const rs = await db()
    .select({ id: reminders.id, state: reminders.state })
    .from(reminders)
    .where(and(eq(reminders.userId, userId), inArray(reminders.id, ids)));
  for (const r of [...cs, ...rs]) map.set(r.id, r.state);
  return map;
}
