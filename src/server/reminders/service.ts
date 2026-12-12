import "server-only";
import { and, asc, eq, lte, ne } from "drizzle-orm";
import { z } from "zod";
import { ALL_DAYS, DEFAULT_TIMEZONE, nextOccurrence, TIME_OF_DAY_RE } from "@/lib/time";
import { db } from "@/server/db/client";
import { commitments, reminders, users } from "@/server/db/schema";
import { env } from "@/server/env";
import { sendMail } from "@/server/mail";
import { aad, decrypt, encrypt } from "@/server/security/crypto";
import { logger } from "@/server/logger";
import { sendToUser, type Sender } from "./push";

export const MAX_REMINDERS_PER_USER = 20;

export const reminderInputSchema = z.object({
  kind: z.enum(["commitment", "evening_review", "weekly_review", "saying"]),
  label: z.string().trim().min(1).max(200),
  timeOfDay: z.string().regex(TIME_OF_DAY_RE),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  commitmentId: z.uuid().optional(),
  channel: z.enum(["push", "email"]).default("push"),
});

export type ReminderInput = z.infer<typeof reminderInputSchema>;

export type ReminderView = {
  id: string;
  kind: ReminderInput["kind"];
  label: string;
  timeOfDay: string;
  daysOfWeek: number[];
  channel: "push" | "email";
  enabled: boolean;
  nextRunAt: string;
};

export class ReminderLimitError extends Error {}

export async function createReminder(userId: string, timezone: string, raw: unknown, now = new Date()): Promise<string> {
  const input = reminderInputSchema.parse(raw);
  const tz = timezone || DEFAULT_TIMEZONE;
  const existing = await db().$count(reminders, and(eq(reminders.userId, userId), ne(reminders.state, "declined")));
  if (existing >= MAX_REMINDERS_PER_USER) throw new ReminderLimitError();
  if (input.commitmentId) {
    const [c] = await db()
      .select({ id: commitments.id })
      .from(commitments)
      .where(and(eq(commitments.id, input.commitmentId), eq(commitments.userId, userId)));
    if (!c) throw new Error("Commitment not found");
  }
  const days = [...new Set(input.daysOfWeek)].sort();
  const [row] = await db()
    .insert(reminders)
    .values({
      userId,
      kind: input.kind,
      commitmentId: input.commitmentId ?? null,
      labelEnc: encrypt(input.label, aad.reminder(userId)),
      timeOfDay: input.timeOfDay,
      daysOfWeek: days,
      channel: input.channel,
      timezone: tz,
      nextRunAt: nextOccurrence(now, input.timeOfDay, days, tz),
    })
    .returning({ id: reminders.id });
  return row!.id;
}

export async function listReminders(userId: string): Promise<ReminderView[]> {
  const rows = await db()
    .select()
    .from(reminders)
    .where(and(eq(reminders.userId, userId), eq(reminders.state, "active")))
    .orderBy(asc(reminders.timeOfDay));
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    label: decrypt(r.labelEnc, aad.reminder(userId)),
    timeOfDay: r.timeOfDay,
    daysOfWeek: r.daysOfWeek,
    channel: r.channel,
    enabled: r.enabled,
    nextRunAt: r.nextRunAt.toISOString(),
  }));
}

export async function getReminder(userId: string, id: string): Promise<(ReminderView & { timezone: string }) | null> {
  const [r] = await db()
    .select()
    .from(reminders)
    .where(and(eq(reminders.id, id), eq(reminders.userId, userId), eq(reminders.state, "active")));
  if (!r) return null;
  return {
    id: r.id,
    kind: r.kind,
    label: decrypt(r.labelEnc, aad.reminder(userId)),
    timeOfDay: r.timeOfDay,
    daysOfWeek: r.daysOfWeek,
    channel: r.channel,
    enabled: r.enabled,
    nextRunAt: r.nextRunAt.toISOString(),
    timezone: r.timezone,
  };
}

export async function setReminderEnabled(userId: string, id: string, enabled: boolean, now = new Date()): Promise<void> {
  const [r] = await db().select().from(reminders).where(and(eq(reminders.id, id), eq(reminders.userId, userId)));
  if (!r) return;
  await db()
    .update(reminders)
    .set({ enabled, nextRunAt: enabled ? nextOccurrence(now, r.timeOfDay, r.daysOfWeek, r.timezone) : r.nextRunAt })
    .where(eq(reminders.id, id));
}

export async function deleteReminder(userId: string, id: string): Promise<void> {
  await db().delete(reminders).where(and(eq(reminders.id, id), eq(reminders.userId, userId)));
}

const KIND_URL: Record<ReminderInput["kind"], string> = {
  commitment: "/home",
  evening_review: "/review/evening",
  weekly_review: "/home",
  saying: "/home",
};

/**
 * Sends every reminder that is due and schedules its next run. Each reminder
 * is claimed with a conditional update first, so overlapping cron runs never
 * send the same reminder twice. A reminder missed by more than 6 hours (e.g.
 * after an outage) is rescheduled without sending, so nobody gets a stale
 * "time for tahajjud" in the afternoon.
 */
export async function sendDueReminders(now = new Date(), sender?: Sender, batch = 200): Promise<{ sent: number; skipped: number }> {
  const due = await db()
    .select()
    .from(reminders)
    .where(and(eq(reminders.enabled, true), eq(reminders.state, "active"), lte(reminders.nextRunAt, now)))
    .orderBy(asc(reminders.nextRunAt))
    .limit(batch);

  let sent = 0;
  let skipped = 0;
  for (const r of due) {
    const next = nextOccurrence(now, r.timeOfDay, r.daysOfWeek, r.timezone || DEFAULT_TIMEZONE);
    const [claimed] = await db()
      .update(reminders)
      .set({ nextRunAt: next, lastSentAt: now })
      .where(and(eq(reminders.id, r.id), eq(reminders.nextRunAt, r.nextRunAt)))
      .returning({ id: reminders.id });
    if (!claimed) continue; // another run took it
    if (now.getTime() - r.nextRunAt.getTime() > 6 * 3_600_000) {
      skipped++;
      continue;
    }
    try {
      const label = decrypt(r.labelEnc, aad.reminder(r.userId));
      if (r.channel === "email") await emailReminder(r.userId, label, KIND_URL[r.kind]);
      else await sendToUser(r.userId, { title: "تذكير", body: label, url: KIND_URL[r.kind], tag: `reminder-${r.id}` }, sender);
      sent++;
    } catch (err) {
      logger.error({ event: "reminder.send_failed", reminderId: r.id, err: (err as Error).name }, "reminder failed");
    }
  }
  return { sent, skipped };
}

async function emailReminder(userId: string, label: string, path: string): Promise<void> {
  const [u] = await db().select({ email: users.email }).from(users).where(eq(users.id, userId));
  if (!u) return;
  const e = env();
  const link = `${e.APP_URL}${path}`;
  const safe = label.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  await sendMail({
    to: u.email,
    subject: `تذكير: ${label.slice(0, 60)}`,
    text: `${label}\n\n${link}\n\nيمكنك تعديل التذكيرات أو إيقافها من صفحة التذكيرات في ${e.APP_NAME}.`,
    html: `<div dir="rtl" lang="ar" style="font-family:Tahoma,Arial,sans-serif;line-height:1.8"><p style="font-size:17px">${safe}</p><p><a href="${link}">افتح ${e.APP_NAME}</a></p><p style="color:#5f6b6a;font-size:13px">يمكنك تعديل التذكيرات أو إيقافها من صفحة التذكيرات.</p></div>`,
  });
}

export { ALL_DAYS };
