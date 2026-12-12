import "server-only";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { normalizeCard, type SessionCard } from "@/lib/mentor-view";
import { db } from "@/server/db/client";
import { commitments, practiceBacklog, sessionCards } from "@/server/db/schema";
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
  return rows.map((r) => ({ id: r.id, conversationId: r.conversationId, createdAt: r.createdAt, card: normalizeCard(decryptJson(r.cardEnc, aad.card(userId))) }));
}

export async function getCard(userId: string, id: string): Promise<CardSummary | null> {
  const [r] = await db()
    .select()
    .from(sessionCards)
    .where(and(eq(sessionCards.id, id), eq(sessionCards.userId, userId)));
  return r ? { id: r.id, conversationId: r.conversationId, createdAt: r.createdAt, card: normalizeCard(decryptJson(r.cardEnc, aad.card(userId))) } : null;
}

/** `doneToday`: commitments are mostly daily practices, so "done" resets each local day. */
export type CommitmentView = { id: string; text: string; due: string | null; done: boolean; createdAt: Date };

export async function listOpenCommitments(userId: string, timezone: string, now = new Date()): Promise<CommitmentView[]> {
  const today = localDate(now, timezone);
  const rows = await db()
    .select()
    .from(commitments)
    .where(and(eq(commitments.userId, userId), eq(commitments.state, "active"), isNull(commitments.archivedAt)))
    .orderBy(desc(commitments.createdAt))
    .limit(30);
  return rows.map((r) => ({
    id: r.id,
    text: decrypt(r.textEnc, aad.commitment(userId)),
    due: r.dueText,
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

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The closing summary as an email (plain text and simple RTL HTML). */
export function cardMail(card: SessionCard, date: string, appName: string, link: string): { subject: string; text: string; html: string } {
  const sections: [string, string[]][] = [
    ["هدف الجلسة", card.objective ? [card.objective] : []],
    ["ما اتضح لك", card.insights],
    ["قراراتك", card.decisions],
    ["الخطوات القادمة", card.nextSteps.map((s) => (s.when ? `${s.text} (${s.when})` : s.text))],
    ["حكمة للطريق", card.wisdom ? [card.wisdom] : []],
    ["للجلسة القادمة", card.forNextTime ? [card.forNextTime] : []],
  ];
  const filled = sections.filter(([, items]) => items.length > 0);
  const text = [`خلاصة جلستك في ${appName} — ${date}`, "", ...filled.flatMap(([t, items]) => [t, ...items.map((i) => `• ${i}`), ""]), link].join("\n");
  const html = `<div dir="rtl" lang="ar" style="font-family:Tahoma,Arial,sans-serif;line-height:1.8;color:#1d2a2a;max-width:560px">
<h2 style="color:#1f5f5b;margin:0 0 4px">خلاصة جلستك</h2><p style="color:#5f6b6a;margin:0 0 16px">${escapeHtml(appName)} — ${escapeHtml(date)}</p>
${filled
  .map(
    ([t, items]) =>
      `<h3 style="color:#1f5f5b;font-size:15px;margin:16px 0 4px">${escapeHtml(t)}</h3><ul style="margin:0;padding-inline-start:20px">${items.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ul>`,
  )
  .join("\n")}
<p style="margin-top:24px"><a href="${escapeHtml(link)}" style="color:#1f5f5b">افتح الخلاصة في التطبيق</a></p></div>`;
  return { subject: `خلاصة جلستك — ${date}`, text, html };
}

/** Practices the mentee parked for later, oldest first. */
export async function listBacklog(userId: string): Promise<{ id: string; text: string }[]> {
  const rows = await db()
    .select({ id: practiceBacklog.id, textEnc: practiceBacklog.textEnc })
    .from(practiceBacklog)
    .where(and(eq(practiceBacklog.userId, userId), isNull(practiceBacklog.startedAt)))
    .orderBy(asc(practiceBacklog.position))
    .limit(20);
  return rows.map((r) => ({ id: r.id, text: decrypt(r.textEnc, aad.commitment(userId)) }));
}

export async function removeBacklogItem(userId: string, id: string): Promise<void> {
  await db().delete(practiceBacklog).where(and(eq(practiceBacklog.id, id), eq(practiceBacklog.userId, userId)));
}
