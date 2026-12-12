import "server-only";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { BetaTextBlockParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type { SessionCard } from "@/lib/mentor-view";

/**
 * The mentor's system prompt is Tamer's skill, read from disk unchanged:
 * MENTOR.md, then each reference file under "## Reference: <name>", then
 * APP.md (how the app works around the mentor). It is static, so it sits
 * before the cache breakpoint; everything per-person goes in the first user
 * message as a <context> block.
 */
const MENTOR_DIR = path.join(process.cwd(), "content", "mentor");
export const REFERENCE_FILES = ["life-and-stories", "books-digest", "sayings", "mentoring-framework"] as const;

type Loaded = { text: string; version: string };
let loaded: Promise<Loaded> | undefined;

async function load(): Promise<Loaded> {
  const read = (rel: string) => readFile(path.join(MENTOR_DIR, rel), "utf8").then((s) => s.trim());
  const [mentor, app, versionLabel, ...refs] = await Promise.all([
    read("MENTOR.md"),
    read("APP.md"),
    read("VERSION"),
    ...REFERENCE_FILES.map((name) => read(`references/${name}.md`)),
  ]);
  const text = [
    mentor,
    ...REFERENCE_FILES.map((name, i) => `## Reference: ${name}\n\n${refs[i]}`),
    app,
  ].join("\n\n---\n\n");
  const hash = createHash("sha256").update(text).digest("hex").slice(0, 8);
  return { text, version: `${versionLabel}+${hash}` };
}

function prompt(): Promise<Loaded> {
  loaded ??= load();
  return loaded;
}

/**
 * The skill (cached), then, if any, the reviewer-approved sayings that are
 * not in sayings.md as a second cached block: approving a saying re-caches
 * only that block.
 */
export async function systemBlocks(extra?: string | null): Promise<BetaTextBlockParam[]> {
  const { text } = await prompt();
  const blocks: BetaTextBlockParam[] = [{ type: "text", text, cache_control: { type: "ephemeral", ttl: "1h" } }];
  if (extra)
    blocks.push({
      type: "text",
      text: extra,
      cache_control: { type: "ephemeral", ttl: "1h" },
    });
  return blocks;
}

/** "2026-12-10+1a2b3c4d": the VERSION label plus a hash of the exact prompt bytes. Stored on every session. */
export async function promptVersion(): Promise<string> {
  return (await prompt()).version;
}

/** The verified quotation list, used to check quotes in mentor turns. */
export function sayingsText(): Promise<string> {
  return readFile(path.join(MENTOR_DIR, "references", "sayings.md"), "utf8");
}

export type ConversationContext = {
  name: string;
  language: "ar" | "en";
  register: "msa" | "egyptian" | "en";
  spiritual: "none" | "light" | "full" | null;
  timezone: string;
  today: string;
  kind: "intro" | "regular" | "weekly_review";
  lastSummary: (SessionCard & { date: string }) | null;
  openCommitments: { text: string; due: string | null }[];
  backlog: string[];
  reviewAgenda: string[];
};

/** Per-person context, sent once at the start of a session (fixed for the session, so it caches with the history). */
export function contextBlock(ctx: ConversationContext): string {
  const lines = [
    "<context>",
    `mentee_name: ${ctx.name}`,
    `language: ${ctx.language}`,
    `register: ${ctx.register}`,
    `spiritual_dimension: ${ctx.spiritual ?? "ask"}`,
    `time_zone: ${ctx.timezone}`,
    `today: ${ctx.today}`,
    `session_kind: ${ctx.kind}`,
  ];
  if (ctx.lastSummary) {
    const s = ctx.lastSummary;
    lines.push(
      `last_summary (${s.date}):`,
      `  objective: ${s.objective}`,
      `  insights: ${s.insights.join(" | ")}`,
      `  decisions: ${s.decisions.join(" | ") || "none"}`,
      `  next_steps: ${s.nextSteps.map((n) => (n.when ? `${n.text} (${n.when})` : n.text)).join(" | ") || "none"}`,
      `  for_next_time: ${s.forNextTime}`,
    );
  } else {
    lines.push("last_summary: none (first session)");
  }
  lines.push("open_commitments:", ...(ctx.openCommitments.length ? ctx.openCommitments.map((c) => `- ${c.text}${c.due ? ` (due: ${c.due})` : ""}`) : ["- none"]));
  lines.push("practice_backlog:", ...(ctx.backlog.length ? ctx.backlog.map((b) => `- ${b}`) : ["- none"]));
  if (ctx.kind === "weekly_review") lines.push("review_agenda:", ...(ctx.reviewAgenda.length ? ctx.reviewAgenda.map((a) => `- ${a}`) : ["- (none set)"]));
  lines.push("</context>");
  return lines.join("\n");
}

export function appNote(text: string): string {
  return `<app_note>${text}</app_note>`;
}

/** What a passage block needs; matches src/server/library/search.ts Passage. */
export type PassageForPrompt = {
  ref: string;
  bookTitle: string;
  bookNote: string | null;
  chapter: string | null;
  page: string;
  text: string;
};

const attr = (s: string) => s.replace(/["<>\n]/g, " ").trim();

/**
 * Passages from his books retrieved for this message. OCR text: the mentor
 * draws on it but never quotes it (APP.md, "Passages from his books").
 */
export function libraryBlock(passages: PassageForPrompt[]): string {
  const body = passages
    .map(
      (p) =>
        `<passage ref="${p.ref}" book="${attr(p.bookTitle)}"${p.bookNote ? ` note="${attr(p.bookNote)}"` : ""}${p.chapter ? ` chapter="${attr(p.chapter)}"` : ""} page="${p.page}">\n${p.text.replace(/[<>]/g, " ")}\n</passage>`,
    )
    .join("\n");
  return `<library>\n${body}\n</library>`;
}

/** Refs of passages already given in this conversation, so they are not sent twice. */
export function refsIn(text: string): string[] {
  return [...text.matchAll(/<passage ref="([a-z0-9_-]+:\d+)"/g)].map((m) => m[1]!);
}

/** Passage bodies in earlier turns, for the verbatim check. */
export function passageTexts(text: string): string[] {
  return [...text.matchAll(/<passage [^>]*>\n([\s\S]*?)\n<\/passage>/g)].map((m) => m[1]!);
}

/**
 * Sayings a reviewer approved that are not in sayings.md (for example, ones
 * proposed from the library). Quotable exactly like sayings.md entries.
 */
export function approvedSayingsBlock(items: { text: string; sourceBook: string; sourceDetail: string | null }[]): string | null {
  if (!items.length) return null;
  return [
    "## Reference: approved sayings added by the reviewer",
    "",
    "Verified by the app's reviewer against his books. Quote these exactly, inside «…», like the entries in sayings.md.",
    "",
    ...items.map((s) => `- «${s.text}» — ${s.sourceBook}${s.sourceDetail ? `، ${s.sourceDetail}` : ""}`),
  ].join("\n");
}
