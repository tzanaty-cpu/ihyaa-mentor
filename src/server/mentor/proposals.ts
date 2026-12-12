import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import type { ProposalView } from "@/lib/mentor-view";
import { parseRrule, parseLocalDateTime, weekdayOf } from "@/lib/rrule";
import { DEFAULT_TIMEZONE, nextOccurrence } from "@/lib/time";
import { db } from "@/server/db/client";
import { commitments, reminders, users } from "@/server/db/schema";
import { aad, decrypt, encrypt } from "@/server/security/crypto";
import { MAX_REMINDERS_PER_USER } from "@/server/reminders/service";

/**
 * What the mentor proposes (a commitment, reminders, the weekly review) is
 * saved as "proposed" and shown to the mentee as a chip. Nothing is
 * scheduled until they confirm. Their answer is passed back to the mentor
 * as an app note on the next turn.
 */
type Ctx = { userId: string; conversationId: string; timezone: string };
const DAYS_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

export class ProposalError extends Error {}

export async function proposeCommitment(ctx: Ctx, text: string, due: string | undefined): Promise<ProposalView> {
  const [row] = await db()
    .insert(commitments)
    .values({
      userId: ctx.userId,
      conversationId: ctx.conversationId,
      textEnc: encrypt(text, aad.commitment(ctx.userId)),
      dueText: due ?? null,
      state: "proposed",
    })
    .returning({ id: commitments.id });
  return { kind: "commitment", ids: [row!.id], title: text, detail: due ?? null, state: "proposed" };
}

function describe(times: string[], days: number[]): string {
  const when = days.length === 7 ? "كل يوم" : days.map((d) => DAYS_AR[d]).join("، ");
  return `${when} · ${times.join("، ")}`;
}

async function insertReminderGroup(
  ctx: Ctx,
  kind: "commitment" | "weekly_review",
  label: string,
  times: string[],
  days: number[],
  channel: "push" | "email",
  now: Date,
): Promise<string[]> {
  const existing = await db().$count(reminders, and(eq(reminders.userId, ctx.userId), ne(reminders.state, "declined")));
  if (existing + times.length > MAX_REMINDERS_PER_USER) throw new ProposalError(`The mentee already has ${existing} reminders (limit ${MAX_REMINDERS_PER_USER}).`);
  const tz = ctx.timezone || DEFAULT_TIMEZONE;
  const groupId = randomUUID();
  const rows = await db()
    .insert(reminders)
    .values(
      times.map((t) => ({
        userId: ctx.userId,
        conversationId: ctx.conversationId,
        groupId,
        kind,
        channel,
        state: "proposed" as const,
        labelEnc: encrypt(label, aad.reminder(ctx.userId)),
        timeOfDay: t,
        daysOfWeek: days,
        timezone: tz,
        nextRunAt: nextOccurrence(now, t, days, tz),
      })),
    )
    .returning({ id: reminders.id });
  return rows.map((r) => r.id);
}

export async function proposeReminder(
  ctx: Ctx,
  input: { title: string; body?: string; rrule: string; start: string; channel?: "email" | "push" | "calendar" },
  now = new Date(),
): Promise<ProposalView> {
  if (input.channel === "calendar") throw new ProposalError("Calendar reminders are not available yet. Use push or email.");
  const schedule = parseRrule(input.rrule, input.start);
  if ("error" in schedule) throw new ProposalError(schedule.error);
  const label = input.body ? `${input.title} — ${input.body}` : input.title;
  const ids = await insertReminderGroup(ctx, "commitment", label, schedule.times, schedule.days, input.channel ?? "push", now);
  return { kind: "reminder", ids, title: input.title, detail: describe(schedule.times, schedule.days), state: "proposed" };
}

export async function proposeReview(ctx: Ctx, input: { at: string; title: string; agenda: string[] }, now = new Date()): Promise<ProposalView> {
  const at = parseLocalDateTime(input.at);
  if (!at) throw new ProposalError("at must be local time YYYY-MM-DDTHH:MM");
  const time = `${String(at.hour).padStart(2, "0")}:${String(at.minute).padStart(2, "0")}`;
  const day = weekdayOf(at.year, at.month, at.day);
  const ids = await insertReminderGroup(ctx, "weekly_review", input.title, [time], [day], "push", now);
  await db()
    .update(users)
    .set({ reviewAgendaEnc: encrypt(JSON.stringify(input.agenda), aad.review(ctx.userId)) })
    .where(eq(users.id, ctx.userId));
  return { kind: "review", ids, title: input.title, detail: describe([time], [day]), state: "proposed" };
}

/** The mentee's answer to a chip. Only their own proposals, only once. */
export async function decideProposal(userId: string, kind: ProposalView["kind"], ids: string[], accept: boolean): Promise<void> {
  if (ids.length === 0 || ids.length > 6) throw new ProposalError("Invalid proposal");
  const state = accept ? ("active" as const) : ("declined" as const);
  if (kind === "commitment") {
    await db()
      .update(commitments)
      .set({ state })
      .where(and(inArray(commitments.id, ids), eq(commitments.userId, userId), eq(commitments.state, "proposed")));
    return;
  }
  const updated = await db()
    .update(reminders)
    .set({ state, enabled: accept })
    .where(and(inArray(reminders.id, ids), eq(reminders.userId, userId), eq(reminders.state, "proposed")))
    .returning({ daysOfWeek: reminders.daysOfWeek, kind: reminders.kind });
  const review = updated.find((r) => r.kind === "weekly_review");
  if (accept && review) await db().update(users).set({ weeklyReviewDay: review.daysOfWeek[0] ?? null }).where(eq(users.id, userId));
}

/** Answers the mentor has not heard yet, as app-note lines; marks them heard. */
export async function takeDecisionNotes(userId: string, conversationId: string): Promise<string[]> {
  const notes: string[] = [];
  const now = new Date();
  const cs = await db()
    .update(commitments)
    .set({ decisionReportedAt: now })
    .where(
      and(eq(commitments.userId, userId), eq(commitments.conversationId, conversationId), ne(commitments.state, "proposed"), isNull(commitments.decisionReportedAt)),
    )
    .returning({ textEnc: commitments.textEnc, state: commitments.state });
  for (const c of cs) notes.push(`commitment "${decrypt(c.textEnc, aad.commitment(userId))}": mentee ${c.state === "active" ? "confirmed" : "declined"}`);
  const rs = await db()
    .update(reminders)
    .set({ decisionReportedAt: now })
    .where(and(eq(reminders.userId, userId), eq(reminders.conversationId, conversationId), ne(reminders.state, "proposed"), isNull(reminders.decisionReportedAt)))
    .returning({ labelEnc: reminders.labelEnc, state: reminders.state, timeOfDay: reminders.timeOfDay, kind: reminders.kind, groupId: reminders.groupId });
  const seen = new Set<string>();
  for (const r of rs) {
    const key = r.groupId ?? r.labelEnc;
    if (seen.has(key)) continue;
    seen.add(key);
    const what = r.kind === "weekly_review" ? "weekly review" : "reminder";
    notes.push(`${what} "${decrypt(r.labelEnc, aad.reminder(userId))}": mentee ${r.state === "active" ? "confirmed" : "declined"}`);
  }
  return notes;
}
