import "server-only";
import type { BetaToolResultBlockParam, BetaToolUseBlock } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type { ViewPart } from "@/lib/mentor-view";
import { getApprovedSaying, searchSayings } from "@/server/content/sayings";
import { getVerses, QuranRangeError } from "@/server/content/quran";
import { isToolName, toolInputSchemas } from "./tools";
import { saveSessionClose, SessionAlreadyClosedError } from "./session-close";

export type ToolOutcome = {
  result: BetaToolResultBlockParam;
  /** What the student sees for this call, if anything. */
  part?: ViewPart;
  closedSession?: boolean;
};

type Ctx = { userId: string; conversationId: string };

function ok(block: BetaToolUseBlock, payload: unknown): BetaToolResultBlockParam {
  return { type: "tool_result", tool_use_id: block.id, content: JSON.stringify(payload) };
}

function fail(block: BetaToolUseBlock, message: string): BetaToolResultBlockParam {
  return { type: "tool_result", tool_use_id: block.id, is_error: true, content: message };
}

/**
 * Runs one tool call. Input is validated against the schema first (inputs
 * stream without server-side validation); invalid input is returned to the
 * model as an error so it can retry, never executed.
 */
export async function executeTool(block: BetaToolUseBlock, ctx: Ctx): Promise<ToolOutcome> {
  if (!isToolName(block.name)) return { result: fail(block, `Unknown tool ${block.name}`) };
  const parsed = toolInputSchemas[block.name].safeParse(block.input);
  if (!parsed.success) {
    return { result: fail(block, JSON.stringify({ INVALID_INPUT: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) })) };
  }

  switch (block.name) {
    case "find_saying": {
      const { query } = toolInputSchemas.find_saying.parse(block.input);
      const results = await searchSayings(query);
      return {
        result: ok(block, {
          results: results.map((s) => ({ id: s.id, text: s.text, source: [s.sourceBook, s.sourceDetail].filter(Boolean).join("، ") })),
          note: results.length ? "Cite at most one, with cite_saying." : "No approved saying matches. Speak in your own words; do not quote.",
        }),
      };
    }
    case "cite_saying": {
      const { saying_id } = toolInputSchemas.cite_saying.parse(block.input);
      const saying = await getApprovedSaying(saying_id);
      if (!saying) return { result: fail(block, "No approved saying with that id. Use an id returned by find_saying.") };
      return { result: ok(block, { shown: true }), part: { type: "saying", saying } };
    }
    case "quote_quran": {
      const { surah, from_ayah, to_ayah } = toolInputSchemas.quote_quran.parse(block.input);
      try {
        const quote = await getVerses(surah, from_ayah, to_ayah ?? from_ayah);
        return {
          result: ok(block, { shown: true, surah: quote.surahName, ayahs: `${quote.fromAyah}-${quote.toAyah}`, text: quote.verses.map((v) => v.text).join(" ") }),
          part: { type: "quran", quote },
        };
      } catch (err) {
        if (err instanceof QuranRangeError) return { result: fail(block, err.message) };
        throw err;
      }
    }
    case "refer_to_support": {
      const { kind } = toolInputSchemas.refer_to_support.parse(block.input);
      return { result: ok(block, { shown: true, kind }), part: { type: "support", kind } };
    }
    case "close_session": {
      const input = toolInputSchemas.close_session.parse(block.input);
      try {
        const saved = await saveSessionClose(ctx, input);
        return {
          result: ok(block, { saved: true, note: "The session is now closed. Say a short, warm goodbye." }),
          part: { type: "card", cardId: saved.cardId, card: saved.card, commitmentIds: saved.commitmentIds },
          closedSession: true,
        };
      } catch (err) {
        if (err instanceof SessionAlreadyClosedError) return { result: fail(block, "This session is already closed.") };
        throw err;
      }
    }
  }
}
