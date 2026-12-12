import "server-only";
import { isNotNull } from "drizzle-orm";
import { z } from "zod";
import { normalizeArabic } from "@/server/content/arabic";
import { db } from "@/server/db/client";
import { auditLog, sayings } from "@/server/db/schema";
import { getPassage } from "@/server/library/search";

/**
 * Reviewer workflow from library to sayings: a reviewer picks words from a
 * passage, and they become a DRAFT saying with the passage's book and page.
 * Only an approved saying can be quoted by the mentor.
 */

export const proposeSchema = z.object({
  passageId: z.uuid(),
  text: z.string().trim().min(5).max(1200),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
});

/**
 * Share of the proposed words found in the passage. The reviewer may fix OCR
 * misreadings, but the saying must still come from that page.
 */
export function overlapWithPassage(text: string, passage: string): number {
  const mine = normalizeArabic(text)
    .split(" ")
    .filter((w) => w.length > 1);
  if (!mine.length) return 0;
  const theirs = new Set(normalizeArabic(passage).split(" "));
  return mine.filter((w) => theirs.has(w)).length / mine.length;
}

export const MIN_OVERLAP = 0.7;

export async function proposeSayingFromPassage(
  reviewerId: string,
  raw: unknown,
): Promise<
  | { ok: true; id: string }
  | { ok: false; reason: "not_found" | "not_from_passage" }
> {
  const input = proposeSchema.parse(raw);
  const passage = await getPassage(input.passageId);
  if (!passage) return { ok: false, reason: "not_found" };
  if (overlapWithPassage(input.text, passage.text) < MIN_OVERLAP)
    return { ok: false, reason: "not_from_passage" };
  const [row] = await db()
    .insert(sayings)
    .values({
      text: input.text,
      sourceBook: passage.bookTitle,
      sourceDetail: [passage.chapter, passage.page]
        .filter(Boolean)
        .join("، ")
        .slice(0, 120),
      tags: input.tags,
      status: "draft",
      createdBy: reviewerId,
      passageId: passage.id,
    })
    .returning({ id: sayings.id });
  await db()
    .insert(auditLog)
    .values({
      actorId: reviewerId,
      action: "saying.propose_from_library",
      targetId: row!.id,
    });
  return { ok: true, id: row!.id };
}

/** Passages that already have a saying proposed from them. */
export async function proposedPassageIds(): Promise<string[]> {
  const rows = await db()
    .select({ id: sayings.passageId })
    .from(sayings)
    .where(isNotNull(sayings.passageId));
  return rows.map((r) => r.id!).filter(Boolean);
}
