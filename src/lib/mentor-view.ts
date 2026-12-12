/**
 * What the chat screen renders. Shared by server (which builds it from model
 * output and tool calls) and client. Quotes, verses and support contacts are
 * always app-rendered parts, never model-typed text.
 */
import type { SupportKind } from "@content/safety";

export type SayingView = { id: string; text: string; sourceBook: string; sourceDetail: string | null };

export type QuranView = {
  surah: number;
  surahName: string;
  fromAyah: number;
  toAyah: number;
  verses: { ayah: number; text: string }[];
};

/** The seven-part closing summary from MENTOR.md (the farewell is the mentor's message itself). */
export type SessionCard = {
  objective: string;
  insights: string[];
  decisions: string[];
  nextSteps: { text: string; when?: string }[];
  wisdom: string;
  forNextTime: string;
};

/** Reads a stored card, including the shape used before the mentor skill was installed. */
export function normalizeCard(raw: unknown): SessionCard {
  const c = (raw ?? {}) as Record<string, unknown>;
  const arr = (v: unknown) => (Array.isArray(v) ? (v as string[]) : typeof v === "string" && v ? [v] : []);
  const legacySaying = c.saying as { text?: string } | null | undefined;
  return {
    objective: String(c.objective ?? c.cameWith ?? ""),
    insights: arr(c.insights ?? c.becameClear),
    decisions: arr(c.decisions),
    nextSteps: Array.isArray(c.nextSteps) ? (c.nextSteps as SessionCard["nextSteps"]) : [],
    wisdom: String(c.wisdom ?? (legacySaying?.text ? `«${legacySaying.text}»` : "")),
    forNextTime: String(c.forNextTime ?? c.bringNextTime ?? ""),
  };
}

export type ProposalView = {
  kind: "commitment" | "reminder" | "review";
  /** Rows confirmed or declined together. */
  ids: string[];
  title: string;
  detail: string | null;
  state: "proposed" | "active" | "declined";
};

export type NoticeCode = "refusal" | "error" | "busy" | "daily_limit" | "truncated";

export type ViewPart =
  | { type: "text"; text: string }
  | { type: "saying"; saying: SayingView }
  | { type: "quran"; quote: QuranView }
  | { type: "support"; kind: SupportKind }
  | { type: "card"; cardId: string; card: SessionCard; commitmentIds: string[] }
  | { type: "proposal"; proposal: ProposalView }
  | { type: "notice"; code: NoticeCode };

export type ChatMessageView = {
  id: string;
  role: "user" | "assistant";
  parts: ViewPart[];
  createdAt: string;
};

/** Events streamed to the browser while a reply is generated (newline-delimited JSON). */
export type StreamEvent =
  | { type: "text"; delta: string }
  | { type: "reset" }
  | { type: "part"; part: ViewPart }
  | { type: "done"; messageId: string | null; closed: boolean }
  | { type: "error"; code: NoticeCode };
