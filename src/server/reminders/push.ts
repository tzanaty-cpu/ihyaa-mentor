import "server-only";
import * as webpush from "web-push";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/server/db/client";
import { pushSubscriptions } from "@/server/db/schema";
import { env, pushEnabled } from "@/server/env";
import { logger } from "@/server/logger";

export const subscriptionSchema = z.object({
  endpoint: z.url().max(1000).refine((u) => u.startsWith("https://"), "endpoint must be https"),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

export async function saveSubscription(userId: string, sub: z.infer<typeof subscriptionSchema>): Promise<void> {
  await db()
    .insert(pushSubscriptions)
    .values({ userId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: { userId, p256dh: sub.keys.p256dh, auth: sub.keys.auth, failureCount: 0 },
    });
}

export async function removeSubscription(userId: string, endpoint: string): Promise<void> {
  await db().delete(pushSubscriptions).where(sql`${pushSubscriptions.userId} = ${userId} and ${pushSubscriptions.endpoint} = ${endpoint}`);
}

export type PushPayload = { title: string; body: string; url: string; tag?: string };

let configured = false;
function configure(): boolean {
  if (!pushEnabled()) return false;
  if (!configured) {
    const e = env();
    webpush.setVapidDetails(e.VAPID_SUBJECT, e.VAPID_PUBLIC_KEY!, e.VAPID_PRIVATE_KEY!);
    configured = true;
  }
  return true;
}

export type Sender = (sub: { endpoint: string; p256dh: string; auth: string }, payload: string) => Promise<{ statusCode: number }>;

const defaultSender: Sender = (sub, payload) =>
  webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, { TTL: 3600, urgency: "normal" });

/** Sends to every device the person has registered; prunes subscriptions the push service says are gone. */
export async function sendToUser(userId: string, payload: PushPayload, sender: Sender = defaultSender): Promise<number> {
  if (sender === defaultSender && !configure()) return 0;
  const subs = await db().select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
  let delivered = 0;
  for (const sub of subs) {
    try {
      await sender(sub, JSON.stringify(payload));
      delivered++;
      await db().update(pushSubscriptions).set({ lastSuccessAt: new Date(), failureCount: 0 }).where(eq(pushSubscriptions.id, sub.id));
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410 || sub.failureCount >= 5) {
        await db().delete(pushSubscriptions).where(eq(pushSubscriptions.id, sub.id));
      } else {
        await db()
          .update(pushSubscriptions)
          .set({ failureCount: sql`${pushSubscriptions.failureCount} + 1` })
          .where(eq(pushSubscriptions.id, sub.id));
      }
      logger.warn({ event: "push.failed", status }, "push delivery failed");
    }
  }
  return delivered;
}
