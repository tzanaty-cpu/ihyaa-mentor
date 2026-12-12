import "server-only";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { DISCLOSURE_VERSION } from "@content/disclosures";
import { normalizeCard } from "@/lib/mentor-view";
import { db } from "@/server/db/client";
import {
  commitments,
  conversations,
  messages,
  practiceBacklog,
  reminders,
  reviews,
  sessionCards,
  users,
  type Consents,
  type User,
} from "@/server/db/schema";
import { aad, decrypt, decryptJson } from "@/server/security/crypto";
import { logger } from "@/server/logger";

export const nicknameSchema = z
  .string()
  .trim()
  .min(2)
  .max(30)
  .regex(/^[\p{L}\p{N} _.-]+$/u, "letters and numbers only");

export const onboardingSchema = z.object({
  nickname: nicknameSchema,
  ageConfirmed: z.literal(true),
  residesInEgypt: z.literal(true),
  disclosuresAccepted: z.literal(true),
  historyConsent: z.literal(true),
  reviewSampleOptIn: z.boolean(),
  language: z.enum(["ar", "en"]).default("ar"),
  register: z.enum(["msa", "egyptian", "en"]).default("msa"),
  spiritualPref: z.enum(["none", "light", "full"]).nullable().default(null),
});

export async function completeOnboarding(userId: string, raw: unknown): Promise<void> {
  const input = onboardingSchema.parse(raw);
  const consents: Consents = {
    disclosureVersion: DISCLOSURE_VERSION,
    ageConfirmed: true,
    residesInEgypt: true,
    reviewSampleOptIn: input.reviewSampleOptIn,
    historyConsent: true,
    acceptedAt: new Date().toISOString(),
  };
  await db()
    .update(users)
    .set({
      nickname: input.nickname,
      consents,
      onboardedAt: new Date(),
      language: input.language,
      register: input.language === "en" ? "en" : input.register,
      spiritualPref: input.spiritualPref,
    })
    .where(eq(users.id, userId));
}

export function needsDisclosureRefresh(user: User): boolean {
  return Boolean(user.onboardedAt) && user.consents?.disclosureVersion !== DISCLOSURE_VERSION;
}

export const settingsSchema = z.object({
  nickname: nicknameSchema,
  weeklyReviewDay: z.number().int().min(0).max(6).nullable(),
  reviewSampleOptIn: z.boolean(),
  language: z.enum(["ar", "en"]),
  register: z.enum(["msa", "egyptian", "en"]),
  spiritualPref: z.enum(["none", "light", "full"]).nullable(),
});

/** Accepting a new disclosure version (shown again after a wording change). */
export async function reacceptDisclosures(user: User): Promise<void> {
  if (!user.consents) return;
  await db()
    .update(users)
    .set({ consents: { ...user.consents, disclosureVersion: DISCLOSURE_VERSION, historyConsent: true, acceptedAt: new Date().toISOString() } })
    .where(eq(users.id, user.id));
}

export async function setLanguage(userId: string, language: "ar" | "en"): Promise<void> {
  const [u] = await db().select({ register: users.register }).from(users).where(eq(users.id, userId));
  const register = language === "en" ? "en" : u?.register === "en" ? "msa" : (u?.register ?? "msa");
  await db().update(users).set({ language, register }).where(eq(users.id, userId));
}

export async function updateSettings(user: User, raw: unknown): Promise<void> {
  const input = settingsSchema.parse(raw);
  await db()
    .update(users)
    .set({
      nickname: input.nickname,
      weeklyReviewDay: input.weeklyReviewDay,
      language: input.language,
      register: input.language === "en" ? "en" : input.register === "en" ? "msa" : input.register,
      spiritualPref: input.spiritualPref,
      consents: user.consents ? { ...user.consents, reviewSampleOptIn: input.reviewSampleOptIn } : user.consents,
    })
    .where(eq(users.id, user.id));
}

/** Everything we hold about a person, decrypted, as one JSON document (right of access). */
export async function exportAccount(user: User): Promise<Record<string, unknown>> {
  const k = (fn: (id: string) => string) => fn(user.id);
  const convs = await db().select().from(conversations).where(eq(conversations.userId, user.id)).orderBy(asc(conversations.createdAt));
  const msgs = await db().select().from(messages).where(eq(messages.userId, user.id)).orderBy(asc(messages.conversationId), asc(messages.seq));
  const cards = await db().select().from(sessionCards).where(eq(sessionCards.userId, user.id));
  const comms = await db().select().from(commitments).where(eq(commitments.userId, user.id));
  const rems = await db().select().from(reminders).where(eq(reminders.userId, user.id));
  const revs = await db().select().from(reviews).where(eq(reviews.userId, user.id));
  const backlog = await db().select().from(practiceBacklog).where(eq(practiceBacklog.userId, user.id)).orderBy(asc(practiceBacklog.position));
  return {
    exportedAt: new Date().toISOString(),
    profile: {
      email: user.email,
      nickname: user.nickname,
      timezone: user.timezone,
      language: user.language,
      register: user.register,
      spiritualPref: user.spiritualPref,
      consents: user.consents,
      createdAt: user.createdAt,
    },
    conversations: convs.map((c) => ({
      id: c.id,
      status: c.status,
      kind: c.kind,
      promptVersion: c.promptVersion,
      createdAt: c.createdAt,
      messages: msgs
        .filter((m) => m.conversationId === c.id && m.viewEnc)
        .map((m) => ({ kind: m.kind, at: m.createdAt, ...(decryptJson(m.viewEnc!, k(aad.message)) as object) })),
    })),
    sessionCards: cards.map((c) => ({ createdAt: c.createdAt, ...normalizeCard(decryptJson(c.cardEnc, k(aad.card))) })),
    commitments: comms.map((c) => ({ text: decrypt(c.textEnc, k(aad.commitment)), due: c.dueText, state: c.state, done: Boolean(c.doneAt), createdAt: c.createdAt })),
    practiceBacklog: backlog.map((b) => ({ text: decrypt(b.textEnc, k(aad.commitment)), createdAt: b.createdAt })),
    reminders: rems.map((r) => ({ label: decrypt(r.labelEnc, k(aad.reminder)), time: r.timeOfDay, days: r.daysOfWeek, channel: r.channel, state: r.state, enabled: r.enabled })),
    reviews: revs.map((r) => ({ kind: r.kind, date: r.localDate, answers: decryptJson(r.answersEnc, k(aad.review)) })),
  };
}

/**
 * Deletes the person and, through ON DELETE CASCADE, every row they own:
 * sessions, conversations, messages, cards, commitments, reminders, push
 * subscriptions, reviews, reports and usage counts.
 */
export async function deleteAccount(userId: string): Promise<void> {
  await db().delete(users).where(eq(users.id, userId));
  logger.info({ event: "account.deleted" }, "account deleted");
}
