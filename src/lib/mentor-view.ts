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

export type SessionCard = {
  cameWith: string;
  becameClear: string;
  decisions: string[];
  nextSteps: { text: string; when?: string }[];
  saying: SayingView | null;
  bringNextTime: string;
};

export type NoticeCode = "refusal" | "error" | "busy" | "daily_limit" | "truncated";

export type ViewPart =
  | { type: "text"; text: string }
  | { type: "saying"; saying: SayingView }
  | { type: "quran"; quote: QuranView }
  | { type: "support"; kind: SupportKind }
  | { type: "card"; cardId: string; card: SessionCard; commitmentIds: string[] }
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
