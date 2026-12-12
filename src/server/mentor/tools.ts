import "server-only";
import type { BetaTool } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { z } from "zod";
import { MAX_VERSES_PER_QUOTE } from "@/server/content/quran";

/**
 * Tool definitions sent to the model, kept in a fixed order so the prompt
 * cache prefix (tools -> system -> messages) never changes between requests.
 */
export const toolInputSchemas = {
  find_saying: z.object({ query: z.string().trim().min(1).max(200) }),
  cite_saying: z.object({ saying_id: z.string().trim().min(1).max(64) }),
  quote_quran: z.object({
    surah: z.number().int().min(1).max(114),
    from_ayah: z.number().int().min(1).max(286),
    to_ayah: z.number().int().min(1).max(286).optional(),
  }),
  refer_to_support: z.object({ kind: z.enum(["crisis", "health", "fiqh", "family"]) }),
  close_session: z.object({
    came_with: z.string().trim().min(1).max(600),
    became_clear: z.string().trim().min(1).max(800),
    decisions: z.array(z.string().trim().min(1).max(300)).max(5),
    next_steps: z
      .array(z.object({ text: z.string().trim().min(1).max(300), when: z.string().trim().max(100).optional() }))
      .max(5),
    saying_id: z.string().trim().max(64).nullable().optional(),
    bring_next_time: z.string().trim().min(1).max(400),
  }),
} as const;

export type ToolName = keyof typeof toolInputSchemas;

export function isToolName(name: string): name is ToolName {
  return Object.hasOwn(toolInputSchemas, name);
}

export const mentorTools: BetaTool[] = [
  {
    name: "find_saying",
    description:
      "Search the reviewer-approved list of Dr. Hassan Abbas Zaki's sayings. Returns up to 5 matches with ids and sources, or none. Only sayings returned here may be cited.",
    input_schema: {
      type: "object",
      properties: { query: { type: "string", description: "A few Arabic keywords about the theme, e.g. 'الصبر البلاء'" } },
      required: ["query"],
      additionalProperties: false,
    },
    eager_input_streaming: true,
  },
  {
    name: "cite_saying",
    description:
      "Show the student one approved saying, by the id find_saying returned. The app displays the exact text and its book under your message. Never write the saying's words yourself.",
    input_schema: {
      type: "object",
      properties: { saying_id: { type: "string" } },
      required: ["saying_id"],
      additionalProperties: false,
    },
    eager_input_streaming: true,
  },
  {
    name: "quote_quran",
    description: `Show verified Uthmani text of one verse or up to ${MAX_VERSES_PER_QUOTE} consecutive verses. Never type verse text yourself.`,
    input_schema: {
      type: "object",
      properties: {
        surah: { type: "integer", minimum: 1, maximum: 114 },
        from_ayah: { type: "integer", minimum: 1 },
        to_ayah: { type: "integer", minimum: 1, description: "Omit for a single verse" },
      },
      required: ["surah", "from_ayah"],
      additionalProperties: false,
    },
    eager_input_streaming: true,
  },
  {
    name: "refer_to_support",
    description:
      "Show a card with trusted contacts. crisis: suicide, self-harm, immediate danger. family: violence or abuse at home. health: medical or mental-health questions. fiqh: rulings and fatwa questions.",
    input_schema: {
      type: "object",
      properties: { kind: { type: "string", enum: ["crisis", "health", "fiqh", "family"] } },
      required: ["kind"],
      additionalProperties: false,
    },
    eager_input_streaming: true,
  },
  {
    name: "close_session",
    description:
      "End the session and save the structured close as a card the student can reopen. Call once, when the student is ready to finish. Write in the student's language, briefly, from what they actually said.",
    input_schema: {
      type: "object",
      properties: {
        came_with: { type: "string", description: "What they came with, one or two sentences" },
        became_clear: { type: "string", description: "What became clear" },
        decisions: { type: "array", items: { type: "string" }, maxItems: 5 },
        next_steps: {
          type: "array",
          maxItems: 5,
          items: {
            type: "object",
            properties: {
              text: { type: "string", description: "One small concrete practice" },
              when: { type: "string", description: "When, in their words, e.g. 'كل يوم بعد الفجر'" },
            },
            required: ["text"],
            additionalProperties: false,
          },
        },
        saying_id: { type: ["string", "null"], description: "Optional approved saying id to keep on the card" },
        bring_next_time: { type: "string", description: "What to bring to the next session" },
      },
      required: ["came_with", "became_clear", "decisions", "next_steps", "bring_next_time"],
      additionalProperties: false,
    },
    eager_input_streaming: true,
  },
];
