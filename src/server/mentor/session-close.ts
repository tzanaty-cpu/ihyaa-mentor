import "server-only";
import { and, eq, ne } from "drizzle-orm";
import type { z } from "zod";
import type { SessionCard } from "@/lib/mentor-view";
import { normalizeArabic } from "@/server/content/arabic";
import { db } from "@/server/db/client";
import { commitments, conversations, sessionCards } from "@/server/db/schema";
import { aad, decrypt, encrypt, encryptJson } from "@/server/security/crypto";
import type { toolInputSchemas } from "./tools";

export class SessionAlreadyClosedError extends Error {}

type CloseInput = z.infer<typeof toolInputSchemas.close_session>;

const same = (a: string, b: string) => normalizeArabic(a).replace(/\s+/g, " ").trim() === normalizeArabic(b).replace(/\s+/g, " ").trim();

/**
 * Saves the closing summary as the session's card (calling again replaces
 * it, so the mentee can ask for corrections), and turns next steps into
 * commitments unless the mentee already confirmed the same commitment
 * during the session. The session stays open so the mentee can answer
 * "does this capture it?"; starting a new session closes it.
 */
export async function saveSessionClose(
  ctx: { userId: string; conversationId: string },
  input: CloseInput,
): Promise<{ cardId: string; card: SessionCard; commitmentIds: string[] }> {
  const card: SessionCard = {
    objective: input.objective,
    insights: input.insights,
    decisions: input.decisions,
    nextSteps: input.next_steps.map((s) => ({ text: s.text, ...(s.when ? { when: s.when } : {}) })),
    wisdom: input.wisdom,
    forNextTime: input.for_next_time,
  };

  return db().transaction(async (tx) => {
    const [conv] = await tx
      .update(conversations)
      .set({ phase: "closing", objectiveEnc: encrypt(card.objective, aad.message(ctx.userId)), updatedAt: new Date() })
      .where(and(eq(conversations.id, ctx.conversationId), eq(conversations.userId, ctx.userId), eq(conversations.status, "open")))
      .returning({ id: conversations.id });
    if (!conv) throw new SessionAlreadyClosedError();

    const cardEnc = encryptJson(card, aad.card(ctx.userId));
    const [row] = await tx
      .insert(sessionCards)
      .values({ conversationId: ctx.conversationId, userId: ctx.userId, cardEnc })
      .onConflictDoUpdate({ target: sessionCards.conversationId, set: { cardEnc, createdAt: new Date() } })
      .returning({ id: sessionCards.id });
    const cardId = row!.id;

    // Replace commitments made from an earlier version of this card.
    await tx.delete(commitments).where(and(eq(commitments.cardId, cardId), eq(commitments.userId, ctx.userId)));
    const recorded = await tx
      .select({ textEnc: commitments.textEnc })
      .from(commitments)
      .where(and(eq(commitments.userId, ctx.userId), eq(commitments.conversationId, ctx.conversationId), ne(commitments.state, "declined")));
    const known = recorded.map((c) => decrypt(c.textEnc, aad.commitment(ctx.userId)));

    const commitmentIds: string[] = [];
    for (const step of card.nextSteps) {
      if (known.some((k) => same(k, step.text))) continue;
      const [c] = await tx
        .insert(commitments)
        .values({
          userId: ctx.userId,
          cardId,
          conversationId: ctx.conversationId,
          textEnc: encrypt(step.text, aad.commitment(ctx.userId)),
          dueText: step.when ?? null,
          state: "active",
          decisionReportedAt: new Date(),
        })
        .returning({ id: commitments.id });
      commitmentIds.push(c!.id);
    }
    return { cardId, card, commitmentIds };
  });
}
