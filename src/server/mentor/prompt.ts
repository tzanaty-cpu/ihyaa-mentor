import "server-only";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { BetaTextBlockParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";

const MENTOR_DIR = path.join(process.cwd(), "content", "mentor");

let cachedSystem: Promise<BetaTextBlockParam[]> | undefined;

function stripHtmlComments(s: string): string {
  return s.replace(/<!--[\s\S]*?-->/g, "").trim();
}

/** Reads the prompt and reference files once per process. Stable bytes keep the prompt cache warm. */
async function loadSystemText(): Promise<string> {
  const base = stripHtmlComments(await readFile(path.join(MENTOR_DIR, "system-prompt.md"), "utf8"));
  const refDir = path.join(MENTOR_DIR, "references");
  const files = (await readdir(refDir).catch(() => [] as string[]))
    .filter((f) => f.endsWith(".md") && f.toLowerCase() !== "readme.md")
    .sort();
  const refs = await Promise.all(
    files.map(async (f) => `<reference name="${f.replace(/\.md$/, "")}">\n${stripHtmlComments(await readFile(path.join(refDir, f), "utf8"))}\n</reference>`),
  );
  return refs.length ? `${base}\n\n# Reference material from the books\n\n${refs.join("\n\n")}` : base;
}

export function systemBlocks(): Promise<BetaTextBlockParam[]> {
  cachedSystem ??= loadSystemText().then((text) => [{ type: "text", text, cache_control: { type: "ephemeral", ttl: "1h" } }]);
  return cachedSystem;
}

export type ConversationContext = {
  nickname: string;
  localDate: string;
  localTime: string;
  weekdayAr: string;
  bringNextTime: string | null;
  openCommitments: string[];
};

/** Context prepended to the first message of a conversation (fixed for its lifetime, so it caches). */
export function contextBlock(ctx: ConversationContext): string {
  const lines = [
    "<context>",
    `nickname: ${ctx.nickname}`,
    `today: ${ctx.weekdayAr} ${ctx.localDate}, local time ${ctx.localTime} (Cairo)`,
    `from_last_session_bring: ${ctx.bringNextTime ?? "none (first session or nothing noted)"}`,
    "open_commitments:",
    ...(ctx.openCommitments.length ? ctx.openCommitments.map((c) => `- ${c}`) : ["- none"]),
    "</context>",
  ];
  return lines.join("\n");
}
