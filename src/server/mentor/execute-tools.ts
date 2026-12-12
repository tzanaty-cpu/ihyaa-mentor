import "server-only";
import { and, eq } from "drizzle-orm";
import type { BetaToolResultBlockParam, BetaToolUseBlock } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type { ViewPart } from "@/lib/mentor-view";
import { db } from "@/server/db/client";
import { conversations, practiceBacklog } from "@/server/db/schema";
import { aad, encrypt } from "@/server/security/crypto";
import { isToolName, toolInputSchemas } from "./tools";
import { saveSessionClose, SessionAlreadyClosedError } from "./session-close";
import { ProposalError, proposeCommitment, proposeReminder, proposeReview } from "./proposals";

export type ToolOutcome = {
  result: BetaToolResultBlockParam;
  /** What the mentee sees for this call, if anything. */
  part?: ViewPart;
  /** Text the app should check for quote integrity (e.g. the card's wisdom). */
  checkText?: string;
};

export type ToolCtx = { userId: string; conversationId: string; timezone: string };

function ok(block: BetaToolUseBlock, payload: unknown): BetaToolResultBlockParam {
  return { type: "tool_result", tool_use_id: block.id, content: JSON.stringify(payload) };
}

function fail(block: BetaToolUseBlock, message: string): BetaToolResultBlockParam {
  return { type: "tool_result", tool_use_id: block.id, is_error: true, content: message };
}

const AWAITING = "Shown to the mentee as a confirm chip; their answer will come in an app note. Do not ask them to confirm again.";

/**
 * Runs one tool call. Input is validated against the schema first (inputs
 * stream without server-side validation); invalid input goes back to the
 * model as an error so it can retry, and is never executed.
 */
export async function executeTool(block: BetaToolUseBlock, ctx: ToolCtx): Promise<ToolOutcome> {
  if (!isToolName(block.name)) return { result: fail(block, `Unknown tool ${block.name}`) };
  const parsed = toolInputSchemas[block.name].safeParse(block.input);
  if (!parsed.success) {
    return { result: fail(block, JSON.stringify({ INVALID_INPUT: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) })) };
  }

  try {
    switch (block.name) {
      case "update_session_state": {
        const input = toolInputSchemas.update_session_state.parse(block.input);
        await db()
          .update(conversations)
          .set({
            phase: input.phase,
            ...(input.objective ? { objectiveEnc: encrypt(input.objective, aad.message(ctx.userId)) } : {}),
          })
          .where(and(eq(conversations.id, ctx.conversationId), eq(conversations.userId, ctx.userId)));
        return { result: ok(block, { saved: true }) };
      }
      case "record_commitment": {
        const input = toolInputSchemas.record_commitment.parse(block.input);
        const proposal = await proposeCommitment(ctx, input.text, input.due_at);
        return { result: ok(block, { status: "awaiting_mentee_confirmation", note: AWAITING }), part: { type: "proposal", proposal } };
      }
      case "schedule_reminder": {
        const input = toolInputSchemas.schedule_reminder.parse(block.input);
        const proposal = await proposeReminder(ctx, input);
        return {
          result: ok(block, { status: "awaiting_mentee_confirmation", schedule: proposal.detail, note: AWAITING }),
          part: { type: "proposal", proposal },
        };
      }
      case "schedule_review": {
        const input = toolInputSchemas.schedule_review.parse(block.input);
        const proposal = await proposeReview(ctx, input);
        return {
          result: ok(block, { status: "awaiting_mentee_confirmation", schedule: proposal.detail, note: AWAITING }),
          part: { type: "proposal", proposal },
        };
      }
      case "add_practice_backlog": {
        const { text } = toolInputSchemas.add_practice_backlog.parse(block.input);
        const count = await db().$count(practiceBacklog, eq(practiceBacklog.userId, ctx.userId));
        if (count >= 30) return { result: fail(block, "The backlog already has 30 practices.") };
        await db()
          .insert(practiceBacklog)
          .values({ userId: ctx.userId, conversationId: ctx.conversationId, textEnc: encrypt(text, aad.commitment(ctx.userId)), position: count });
        return { result: ok(block, { saved: true, position: count + 1 }) };
      }
      case "refer_to_support": {
        const { kind } = toolInputSchemas.refer_to_support.parse(block.input);
        return { result: ok(block, { shown: true, kind, note: "Verified contacts are on screen. Do not write numbers yourself." }), part: { type: "support", kind } };
      }
      case "close_session": {
        const input = toolInputSchemas.close_session.parse(block.input);
        const saved = await saveSessionClose(ctx, input);
        return {
          result: ok(block, {
            saved: true,
            note: "The summary card is on screen. Write only a short warm farewell and ask whether it captures the session.",
          }),
          part: { type: "card", cardId: saved.cardId, card: saved.card, commitmentIds: saved.commitmentIds },
          checkText: input.wisdom,
        };
      }
    }
  } catch (err) {
    if (err instanceof ProposalError) return { result: fail(block, err.message) };
    if (err instanceof SessionAlreadyClosedError) return { result: fail(block, "This session is already closed.") };
    throw err;
  }
}
