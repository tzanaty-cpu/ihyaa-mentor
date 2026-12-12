import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { ViewPart } from "@/lib/mentor-view";
import { db } from "@/server/db/client";
import { auditLog, messages, qualityFlags, reports, sayings, users } from "@/server/db/schema";
import { aad, decrypt, decryptJson, encrypt, encryptJson } from "@/server/security/crypto";

export const reportSchema = z.object({
  messageId: z.uuid(),
  reason: z.enum(["wrong_quote", "religious_error", "harmful", "tone", "other"]),
  note: z.string().trim().max(1000).optional(),
});

/**
 * Files a report on a mentor answer. A copy of that answer (and only that
 * answer) is stored for the reviewer, encrypted under the report's own id;
 * it is deleted with the reporter's account.
 */
export async function createReport(userId: string, raw: unknown): Promise<string> {
  const input = reportSchema.parse(raw);
  const [msg] = await db()
    .select({ id: messages.id, kind: messages.kind, viewEnc: messages.viewEnc, conversationId: messages.conversationId, seq: messages.seq })
    .from(messages)
    .where(and(eq(messages.id, input.messageId), eq(messages.userId, userId)));
  if (!msg || msg.kind === "user" || !msg.viewEnc) throw new Error("Message not found");

  // The bubble the person saw can span several rows; collect the assistant rows since the last user message.
  const rows = await db()
    .select({ kind: messages.kind, viewEnc: messages.viewEnc, seq: messages.seq })
    .from(messages)
    .where(eq(messages.conversationId, msg.conversationId))
    .orderBy(desc(messages.seq));
  const bubble: ViewPart[][] = [];
  for (const r of rows) {
    if (r.seq > msg.seq) continue;
    if (r.kind === "user") break;
    if (r.viewEnc) bubble.unshift(decryptJson<{ parts: ViewPart[] }>(r.viewEnc, aad.message(userId)).parts);
  }

  const id = randomUUID();
  await db()
    .insert(reports)
    .values({
      id,
      userId,
      messageId: msg.id,
      reason: input.reason,
      excerptEnc: encryptJson(bubble.flat(), aad.report(id)),
      noteEnc: input.note ? encrypt(input.note, aad.report(id)) : null,
    });
  return id;
}

export type ReportView = {
  id: string;
  reason: string;
  status: string;
  createdAt: Date;
  excerpt: ViewPart[];
  note: string | null;
  reviewerNote: string | null;
};

export async function listReports(status: "open" | "reviewed" | "dismissed" = "open"): Promise<ReportView[]> {
  const rows = await db().select().from(reports).where(eq(reports.status, status)).orderBy(desc(reports.createdAt)).limit(100);
  return rows.map((r) => ({
    id: r.id,
    reason: r.reason,
    status: r.status,
    createdAt: r.createdAt,
    excerpt: decryptJson<ViewPart[]>(r.excerptEnc, aad.report(r.id)),
    note: r.noteEnc ? decrypt(r.noteEnc, aad.report(r.id)) : null,
    reviewerNote: r.reviewerNote,
  }));
}

export async function resolveReport(reviewerId: string, id: string, status: "reviewed" | "dismissed", note?: string): Promise<void> {
  await db()
    .update(reports)
    .set({ status, reviewerId, reviewerNote: note?.slice(0, 1000) ?? null, resolvedAt: new Date() })
    .where(eq(reports.id, id));
  await db().insert(auditLog).values({ actorId: reviewerId, action: `report.${status}`, targetId: id });
}

// --- Sayings (reviewer console) ---------------------------------------------

export const sayingInputSchema = z.object({
  text: z.string().trim().min(5).max(1200),
  sourceBook: z.string().trim().min(1).max(120),
  sourceDetail: z.string().trim().max(120).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
});

export async function listAllSayings() {
  return db()
    .select({
      id: sayings.id,
      text: sayings.text,
      sourceBook: sayings.sourceBook,
      sourceDetail: sayings.sourceDetail,
      tags: sayings.tags,
      status: sayings.status,
      approvedAt: sayings.approvedAt,
      approvedByNickname: users.nickname,
    })
    .from(sayings)
    .leftJoin(users, eq(users.id, sayings.approvedBy))
    .orderBy(desc(sayings.createdAt));
}

export async function createSaying(reviewerId: string, raw: unknown): Promise<string> {
  const input = sayingInputSchema.parse(raw);
  const [row] = await db()
    .insert(sayings)
    .values({ ...input, sourceDetail: input.sourceDetail || null, createdBy: reviewerId })
    .returning({ id: sayings.id });
  await db().insert(auditLog).values({ actorId: reviewerId, action: "saying.create", targetId: row!.id });
  return row!.id;
}

export async function setSayingStatus(reviewerId: string, id: string, status: "draft" | "approved" | "retired"): Promise<void> {
  await db()
    .update(sayings)
    .set(status === "approved" ? { status, approvedBy: reviewerId, approvedAt: new Date() } : { status })
    .where(eq(sayings.id, id));
  await db().insert(auditLog).values({ actorId: reviewerId, action: `saying.${status}`, targetId: id });
}

export type QualityFlagView = { id: string; kind: string; detail: string | null; promptVersion: string | null; createdAt: Date };

/**
 * Automatic quality flags for the reviewer: no names and no mentee text, only
 * what was flagged in the mentor's own output (or that a safety check fired).
 */
export async function listQualityFlags(limit = 100): Promise<{ recent: QualityFlagView[]; byVersion: { promptVersion: string | null; kind: string; count: number }[] }> {
  const recent = await db()
    .select({ id: qualityFlags.id, kind: qualityFlags.kind, detail: qualityFlags.detail, promptVersion: qualityFlags.promptVersion, createdAt: qualityFlags.createdAt })
    .from(qualityFlags)
    .orderBy(desc(qualityFlags.createdAt))
    .limit(limit);
  const byVersion = await db()
    .select({ promptVersion: qualityFlags.promptVersion, kind: qualityFlags.kind, count: sql<number>`count(*)::int` })
    .from(qualityFlags)
    .groupBy(qualityFlags.promptVersion, qualityFlags.kind)
    .orderBy(desc(sql`max(${qualityFlags.createdAt})`));
  return { recent, byVersion };
}
