import "server-only";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import type { SessionCard } from "@/lib/mentor-view";
import { db } from "@/server/db/client";
import { commitments, conversations, sessionCards } from "@/server/db/schema";
import { aad, encrypt, encryptJson } from "@/server/security/crypto";
import { getApprovedSaying } from "@/server/content/sayings";
import type { toolInputSchemas } from "./tools";

export class SessionAlreadyClosedError extends Error {}

type CloseInput = z.infer<typeof toolInputSchemas.close_session>;

/** Saves the structured close as a card, turns next steps into commitments, and closes the conversation. */
export async function saveSessionClose(
  ctx: { userId: string; conversationId: string },
  input: CloseInput,
): Promise<{ cardId: string; card: SessionCard; commitmentIds: string[] }> {
  const saying = input.saying_id ? ((await getApprovedSaying(input.saying_id)) ?? null) : null;
  const card: SessionCard = {
    cameWith: input.came_with,
    becameClear: input.became_clear,
    decisions: input.decisions,
    nextSteps: input.next_steps.map((s) => ({ text: s.text, ...(s.when ? { when: s.when } : {}) })),
    saying,
    bringNextTime: input.bring_next_time,
  };

  return db().transaction(async (tx) => {
    const [closed] = await tx
      .update(conversations)
      .set({ status: "closed", closedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(conversations.id, ctx.conversationId), eq(conversations.userId, ctx.userId), eq(conversations.status, "open")))
      .returning({ id: conversations.id });
    if (!closed) throw new SessionAlreadyClosedError();

    const [row] = await tx
      .insert(sessionCards)
      .values({ conversationId: ctx.conversationId, userId: ctx.userId, cardEnc: encryptJson(card, aad.card(ctx.userId)) })
      .returning({ id: sessionCards.id });
    const cardId = row!.id;

    const commitmentIds: string[] = [];
    for (const step of card.nextSteps) {
      const text = step.when ? `${step.text} (${step.when})` : step.text;
      const [c] = await tx
        .insert(commitments)
        .values({ userId: ctx.userId, cardId, textEnc: encrypt(text, aad.commitment(ctx.userId)) })
        .returning({ id: commitments.id });
      commitmentIds.push(c!.id);
    }
    return { cardId, card, commitmentIds };
  });
}
