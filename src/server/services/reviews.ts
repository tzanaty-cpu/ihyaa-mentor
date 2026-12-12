import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { eveningQuestions, weeklyQuestions } from "@content/evening-review";
import { db } from "@/server/db/client";
import { reviews } from "@/server/db/schema";
import { aad, decryptJson, encryptJson } from "@/server/security/crypto";

export type ReviewKind = "evening" | "weekly";

export const questionsFor = (kind: ReviewKind) => (kind === "evening" ? eveningQuestions : weeklyQuestions);

export function answersSchema(kind: ReviewKind) {
  const ids = questionsFor(kind).map((q) => q.id);
  return z.record(z.string(), z.string().trim().max(1000)).refine((a) => Object.keys(a).every((k) => ids.includes(k)), "unknown question");
}

/** One review per kind per local day; saving again replaces it. */
export async function saveReview(userId: string, kind: ReviewKind, localDate: string, raw: unknown): Promise<void> {
  const answers = answersSchema(kind).parse(raw);
  const answersEnc = encryptJson(answers, aad.review(userId));
  await db()
    .insert(reviews)
    .values({ userId, kind, localDate, answersEnc })
    .onConflictDoUpdate({ target: [reviews.userId, reviews.kind, reviews.localDate], set: { answersEnc, createdAt: new Date() } });
}

export async function getReview(userId: string, kind: ReviewKind, localDate: string): Promise<Record<string, string> | null> {
  const [r] = await db()
    .select({ answersEnc: reviews.answersEnc })
    .from(reviews)
    .where(and(eq(reviews.userId, userId), eq(reviews.kind, kind), eq(reviews.localDate, localDate)));
  return r ? decryptJson<Record<string, string>>(r.answersEnc, aad.review(userId)) : null;
}

export async function recentReviewDates(userId: string, kind: ReviewKind, limit = 14): Promise<string[]> {
  const rows = await db()
    .select({ localDate: reviews.localDate })
    .from(reviews)
    .where(and(eq(reviews.userId, userId), eq(reviews.kind, kind)))
    .orderBy(desc(reviews.localDate))
    .limit(limit);
  return rows.map((r) => r.localDate);
}
