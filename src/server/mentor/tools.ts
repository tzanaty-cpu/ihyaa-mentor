import "server-only";
import type { BetaTool } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { z } from "zod";

/**
 * The mentor's tools, from the product spec (docs/spec/product-spec.md §5),
 * plus refer_to_support, which shows operator-verified contacts. Kept in a
 * fixed order so the prompt-cache prefix (tools -> system) never changes.
 * Inputs stream eagerly, so every call is validated here before it runs.
 */
const PHASES = ["opening", "intention", "present", "insight", "wisdom", "options", "commitment", "closing"] as const;
const LOCAL_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;
const short = (max: number) => z.string().trim().min(1).max(max);

export const toolInputSchemas = {
  update_session_state: z.object({
    phase: z.enum(PHASES),
    objective: short(600).optional(),
    insights: z.array(short(300)).max(8).optional(),
    note: z.string().trim().max(300).optional(),
  }),
  record_commitment: z.object({
    text: short(300),
    due_at: z.string().trim().max(40).optional(),
  }),
  schedule_reminder: z.object({
    title: short(120),
    body: z.string().trim().max(300).optional(),
    rrule: short(200),
    start: z.string().trim().regex(LOCAL_DATETIME, "start must be local time YYYY-MM-DDTHH:MM"),
    channel: z.enum(["email", "push", "calendar"]).optional(),
  }),
  add_practice_backlog: z.object({ text: short(300) }),
  schedule_review: z.object({
    at: z.string().trim().regex(LOCAL_DATETIME, "at must be local time YYYY-MM-DDTHH:MM"),
    title: short(120),
    agenda: z.array(short(200)).max(8),
  }),
  refer_to_support: z.object({ kind: z.enum(["crisis", "health", "fiqh", "family"]) }),
  close_session: z.object({
    objective: short(600),
    insights: z.array(short(400)).min(1).max(6),
    decisions: z.array(short(300)).max(6),
    next_steps: z.array(z.object({ text: short(300), when: z.string().trim().max(100).optional() })).max(6),
    wisdom: short(600),
    for_next_time: short(400),
  }),
} as const;

export type ToolName = keyof typeof toolInputSchemas;

export function isToolName(name: string): name is ToolName {
  return Object.hasOwn(toolInputSchemas, name);
}

const str = (description?: string) => ({ type: "string", ...(description ? { description } : {}) });
const strArray = (description?: string) => ({ type: "array", items: { type: "string" }, ...(description ? { description } : {}) });

function tool(name: ToolName, description: string, properties: Record<string, unknown>, required: string[]): BetaTool {
  return {
    name,
    description,
    input_schema: { type: "object", properties, required, additionalProperties: false },
    eager_input_streaming: true,
  };
}

export const mentorTools: BetaTool[] = [
  tool(
    "update_session_state",
    "Silent bookkeeping: record the session phase and, once clear, the objective and key insights. Call when the phase changes. Produces nothing visible.",
    {
      phase: { type: "string", enum: [...PHASES] },
      objective: str("The mentee's objective in their own words"),
      insights: strArray("Key insights so far, in their words"),
      note: str("Anything worth remembering for the closing summary"),
    },
    ["phase"],
  ),
  tool(
    "record_commitment",
    "Save a commitment the mentee has already agreed to, in their words. Only after they said yes. The app shows them a confirm chip; the answer comes back in an app note.",
    { text: str("The commitment, in the mentee's words"), due_at: str("When, as an ISO local date/time or in their words") },
    ["text"],
  ),
  tool(
    "schedule_reminder",
    "Schedule a reminder the mentee agreed to, at a time they agreed to, in their time zone. rrule: FREQ=DAILY or FREQ=WEEKLY;BYDAY=..., optionally BYHOUR=..;BYMINUTE=.. (several BYHOUR values make several daily reminders). Otherwise the time is taken from start. The app shows a confirm chip.",
    {
      title: str("Short reminder title, in the mentee's language"),
      body: str("Optional line shown in the reminder, e.g. the question to carry"),
      rrule: str("e.g. FREQ=DAILY;BYHOUR=4;BYMINUTE=30 or FREQ=WEEKLY;BYDAY=TH"),
      start: str("First occurrence, local time YYYY-MM-DDTHH:MM"),
      channel: { type: "string", enum: ["push", "email", "calendar"], description: "Default push. calendar is not available yet." },
    },
    ["title", "rrule", "start"],
  ),
  tool(
    "add_practice_backlog",
    "Add one practice to the backlog of practices to introduce in later weeks (gradual growth, one at a time).",
    { text: str("The practice, in the mentee's words") },
    ["text"],
  ),
  tool(
    "schedule_review",
    "Schedule the weekly review session on the day and time the mentee chose (local time). Repeats weekly. The app shows a confirm chip.",
    { at: str("First review, local time YYYY-MM-DDTHH:MM"), title: str(), agenda: strArray("What the review will cover") },
    ["at", "title", "agenda"],
  ),
  tool(
    "refer_to_support",
    "Show operator-verified contacts. crisis: suicide, self-harm, immediate danger. family: violence or abuse at home. health: medical or mental-health care. fiqh: a religious ruling. Never write numbers yourself.",
    { kind: { type: "string", enum: ["crisis", "health", "fiqh", "family"] } },
    ["kind"],
  ),
  tool(
    "close_session",
    "Save the closing summary (MENTOR.md phase 7). The app shows it as the summary card; your visible text is only the farewell and the closing question. Call again with corrections if the mentee asks for changes.",
    {
      objective: str("What you came with: the objective in their words"),
      insights: strArray("What became clearer: 3-5 insights in their phrases"),
      decisions: strArray("What you decided"),
      next_steps: {
        type: "array",
        items: {
          type: "object",
          properties: { text: str("A concrete step"), when: str("Timing, in their words") },
          required: ["text"],
          additionalProperties: false,
        },
      },
      wisdom: str("A wisdom for the road: one saying or verse exactly as in sayings.md, in «» or ﴿﴾ with its source, or a clearly marked paraphrase"),
      for_next_time: str("What to bring next time, and a question to carry"),
    },
    ["objective", "insights", "decisions", "next_steps", "wisdom", "for_next_time"],
  ),
];
