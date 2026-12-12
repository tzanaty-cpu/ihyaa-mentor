import "server-only";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { SessionCard } from "@/lib/mentor-view";
import { db } from "@/server/db/client";
import { commitments, sessionCards } from "@/server/db/schema";
import { aad, decrypt, decryptJson } from "@/server/security/crypto";
import { localDate } from "@/lib/time";

export type CardSummary = { id: string; conversationId: string; createdAt: Date; card: SessionCard };

export async function listCards(userId: string, limit = 50): Promise<CardSummary[]> {
  const rows = await db()
    .select()
    .from(sessionCards)
    .where(eq(sessionCards.userId, userId))
    .orderBy(desc(sessionCards.createdAt))
    .limit(limit);
  return rows.map((r) => ({ id: r.id, conversationId: r.conversationId, createdAt: r.createdAt, card: decryptJson<SessionCard>(r.cardEnc, aad.card(userId)) }));
}

export async function getCard(userId: string, id: string): Promise<CardSummary | null> {
  const [r] = await db()
    .select()
    .from(sessionCards)
    .where(and(eq(sessionCards.id, id), eq(sessionCards.userId, userId)));
  return r ? { id: r.id, conversationId: r.conversationId, createdAt: r.createdAt, card: decryptJson<SessionCard>(r.cardEnc, aad.card(userId)) } : null;
}

/** `doneToday`: commitments are mostly daily practices, so "done" resets each local day. */
export type CommitmentView = { id: string; text: string; done: boolean; createdAt: Date };

export async function listOpenCommitments(userId: string, timezone: string, now = new Date()): Promise<CommitmentView[]> {
  const today = localDate(now, timezone);
  const rows = await db()
    .select()
    .from(commitments)
    .where(and(eq(commitments.userId, userId), isNull(commitments.archivedAt)))
    .orderBy(desc(commitments.createdAt))
    .limit(30);
  return rows.map((r) => ({
    id: r.id,
    text: decrypt(r.textEnc, aad.commitment(userId)),
    done: Boolean(r.doneAt && localDate(r.doneAt, timezone) === today),
    createdAt: r.createdAt,
  }));
}

export async function setCommitmentDone(userId: string, id: string, done: boolean): Promise<void> {
  await db()
    .update(commitments)
    .set({ doneAt: done ? new Date() : null })
    .where(and(eq(commitments.id, id), eq(commitments.userId, userId)));
}

export async function archiveCommitment(userId: string, id: string): Promise<void> {
  await db()
    .update(commitments)
    .set({ archivedAt: new Date() })
    .where(and(eq(commitments.id, id), eq(commitments.userId, userId)));
}

export async function getCommitmentText(userId: string, id: string): Promise<string | null> {
  const [r] = await db()
    .select({ textEnc: commitments.textEnc })
    .from(commitments)
    .where(and(eq(commitments.id, id), eq(commitments.userId, userId)));
  return r ? decrypt(r.textEnc, aad.commitment(userId)) : null;
}
