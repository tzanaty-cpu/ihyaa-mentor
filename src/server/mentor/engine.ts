import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { and, asc, desc, eq, isNull, lt, or, sql } from "drizzle-orm";
import type {
  BetaContentBlock,
  BetaContentBlockParam,
  BetaMessage,
  BetaMessageParam,
  BetaToolResultBlockParam,
  BetaToolUseBlock,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type { ChatMessageView, NoticeCode, SessionCard, StreamEvent, ViewPart } from "@/lib/mentor-view";
import { DEFAULT_TIMEZONE, localDate, zonedParts } from "@/lib/time";
import { db } from "@/server/db/client";
import { commitments, conversations, messages, sessionCards, usageDaily, type User } from "@/server/db/schema";
import { env } from "@/server/env";
import { logger } from "@/server/logger";
import { aad, decrypt, decryptJson, encryptJson } from "@/server/security/crypto";
import { executeTool } from "./execute-tools";
import { mentorModel } from "./model";
import { contextBlock, systemBlocks } from "./prompt";
import { mentorTools } from "./tools";

export const MAX_USER_MESSAGE_CHARS = 4000;
const TURN_LOCK_SECONDS = 180;
const WEEKDAYS_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

// ---------------------------------------------------------------------------
// Conversations

export async function startConversation(userId: string): Promise<string> {
  const [row] = await db().insert(conversations).values({ userId }).returning({ id: conversations.id });
  return row!.id;
}

export async function openConversation(userId: string): Promise<string | null> {
  const [row] = await db()
    .select({ id: conversations.id })
    .from(conversations)
    .where(and(eq(conversations.userId, userId), eq(conversations.status, "open")))
    .orderBy(desc(conversations.updatedAt))
    .limit(1);
  return row?.id ?? null;
}

export async function listConversations(userId: string, limit = 50) {
  return db()
    .select({ id: conversations.id, status: conversations.status, createdAt: conversations.createdAt, updatedAt: conversations.updatedAt })
    .from(conversations)
    .where(eq(conversations.userId, userId))
    .orderBy(desc(conversations.updatedAt))
    .limit(limit);
}

type StoredView = { parts: ViewPart[] };

/** The conversation as the person sees it: assistant rows between two user messages merge into one bubble. */
export async function loadConversationView(
  userId: string,
  conversationId: string,
): Promise<{ status: "open" | "closed"; createdAt: Date; messages: ChatMessageView[] } | null> {
  const [conv] = await db()
    .select({ status: conversations.status, createdAt: conversations.createdAt })
    .from(conversations)
    .where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)))
    .limit(1);
  if (!conv) return null;

  const rows = await db()
    .select({ id: messages.id, kind: messages.kind, viewEnc: messages.viewEnc, createdAt: messages.createdAt })
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(asc(messages.seq));

  const out: ChatMessageView[] = [];
  for (const row of rows) {
    if (!row.viewEnc) continue;
    const view = decryptJson<StoredView>(row.viewEnc, aad.message(userId));
    if (row.kind === "user") {
      out.push({ id: row.id, role: "user", parts: view.parts, createdAt: row.createdAt.toISOString() });
      continue;
    }
    const prev = out.at(-1);
    if (prev?.role === "assistant") {
      prev.parts.push(...view.parts);
      prev.id = row.id; // reports point at the latest row of the bubble
    } else {
      out.push({ id: row.id, role: "assistant", parts: [...view.parts], createdAt: row.createdAt.toISOString() });
    }
  }
  return { status: conv.status, createdAt: conv.createdAt, messages: out };
}

// ---------------------------------------------------------------------------
// One turn

export type TurnInput = {
  user: Pick<User, "id" | "nickname" | "timezone">;
  conversationId: string;
  text: string;
  emit: (event: StreamEvent) => void;
  signal?: AbortSignal;
  now?: Date;
};

export type TurnResult = { ok: true; closed: boolean } | { ok: false; code: NoticeCode | "not_found" | "closed" | "locked" | "invalid" };

export async function runTurn(input: TurnInput): Promise<TurnResult> {
  const { user, conversationId, emit } = input;
  const text = input.text.trim();
  if (!text || text.length > MAX_USER_MESSAGE_CHARS) return { ok: false, code: "invalid" };
  const now = input.now ?? new Date();
  const e = env();

  const lock = await acquireTurnLock(user.id, conversationId, now);
  if (lock !== "ok") return { ok: false, code: lock };

  try {
    const day = localDate(now, user.timezone || DEFAULT_TIMEZONE);
    const used = await countMessage(user.id, day);
    if (used > e.MENTOR_DAILY_MESSAGE_LIMIT) {
      emit({ type: "error", code: "daily_limit" });
      return { ok: false, code: "daily_limit" };
    }

    const history = await loadApiHistory(user.id, conversationId);
    let seq = history.nextSeq;

    const userContent: BetaContentBlockParam[] = [];
    if (history.messages.length === 0) {
      userContent.push({ type: "text", text: contextBlock(await buildContext(user, conversationId, now)) });
    }
    userContent.push({ type: "text", text });
    const apiMessages: BetaMessageParam[] = [...history.messages, { role: "user", content: userContent }];
    await insertRow(user.id, conversationId, seq++, "user", userContent, { parts: [{ type: "text", text }] });

    const system = await systemBlocks();
    const model = mentorModel();
    let closed = false;
    let lastAssistantId: string | null = null;

    for (let round = 0; round < e.MENTOR_MAX_TOOL_ROUNDS; round++) {
      let message: BetaMessage;
      try {
        message = await model.run({
          system,
          tools: mentorTools,
          messages: apiMessages,
          signal: input.signal,
          onText: (delta) => emit({ type: "text", delta }),
          onReset: () => emit({ type: "reset" }),
        });
      } catch (err) {
        const code = classifyError(err);
        logger.error({ event: "mentor.model_error", code, conversationId, err: errorSummary(err) }, "model call failed");
        await insertNotice(user.id, conversationId, seq++, code);
        emit({ type: "error", code });
        return { ok: false, code };
      }
      await recordUsage(user.id, day, message);

      if (message.stop_reason === "refusal") {
        await insertNotice(user.id, conversationId, seq++, "refusal");
        emit({ type: "part", part: { type: "notice", code: "refusal" } });
        break;
      }

      const toolUses = message.content.filter((b): b is BetaToolUseBlock => b.type === "tool_use");

      if (toolUses.length > 0 && message.stop_reason === "max_tokens") {
        // A tool input cut off mid-way can still parse; never run it, and never store an unanswered tool call.
        await insertNotice(user.id, conversationId, seq++, "truncated");
        emit({ type: "part", part: { type: "notice", code: "truncated" } });
        break;
      }

      if (toolUses.length === 0) {
        lastAssistantId = await insertRow(user.id, conversationId, seq++, "assistant", message.content, { parts: viewParts(message.content, new Map()) }, model.id, message);
        apiMessages.push({ role: "assistant", content: message.content as BetaContentBlockParam[] });
        if (message.stop_reason === "max_tokens") emit({ type: "part", part: { type: "notice", code: "truncated" } });
        break;
      }

      const results: BetaToolResultBlockParam[] = [];
      const partsByToolId = new Map<string, ViewPart>();
      for (const block of toolUses) {
        const outcome = await executeTool(block, { userId: user.id, conversationId });
        results.push(outcome.result);
        if (outcome.part) {
          partsByToolId.set(block.id, outcome.part);
          emit({ type: "part", part: outcome.part });
        }
        if (outcome.closedSession) closed = true;
      }

      lastAssistantId = await db().transaction(async (tx) => {
        const id = await insertRow(user.id, conversationId, seq++, "assistant", message.content, { parts: viewParts(message.content, partsByToolId) }, model.id, message, tx);
        await insertRow(user.id, conversationId, seq++, "tool_results", results, null, null, undefined, tx);
        return id;
      });
      apiMessages.push({ role: "assistant", content: message.content as BetaContentBlockParam[] });
      apiMessages.push({ role: "user", content: results });
    }

    await db().update(conversations).set({ updatedAt: new Date() }).where(eq(conversations.id, conversationId));
    emit({ type: "done", messageId: lastAssistantId, closed });
    return { ok: true, closed };
  } finally {
    await db().update(conversations).set({ turnLockUntil: null }).where(eq(conversations.id, conversationId));
  }
}

// ---------------------------------------------------------------------------
// Helpers

async function acquireTurnLock(userId: string, conversationId: string, now: Date): Promise<"ok" | "not_found" | "closed" | "locked"> {
  const [locked] = await db()
    .update(conversations)
    .set({ turnLockUntil: new Date(now.getTime() + TURN_LOCK_SECONDS * 1000) })
    .where(
      and(
        eq(conversations.id, conversationId),
        eq(conversations.userId, userId),
        eq(conversations.status, "open"),
        or(isNull(conversations.turnLockUntil), lt(conversations.turnLockUntil, now)),
      ),
    )
    .returning({ id: conversations.id });
  if (locked) return "ok";
  const [conv] = await db()
    .select({ status: conversations.status })
    .from(conversations)
    .where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)))
    .limit(1);
  if (!conv) return "not_found";
  return conv.status === "closed" ? "closed" : "locked";
}

async function loadApiHistory(userId: string, conversationId: string): Promise<{ messages: BetaMessageParam[]; nextSeq: number }> {
  const rows = await db()
    .select({ seq: messages.seq, kind: messages.kind, apiEnc: messages.apiEnc })
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(asc(messages.seq));
  const out: BetaMessageParam[] = [];
  for (const row of rows) {
    if (!row.apiEnc) continue;
    const content = decryptJson<BetaContentBlockParam[]>(row.apiEnc, aad.message(userId));
    out.push({ role: row.kind === "assistant" ? "assistant" : "user", content });
  }
  return { messages: out, nextSeq: (rows.at(-1)?.seq ?? 0) + 1 };
}

type Tx = Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0];

async function insertRow(
  userId: string,
  conversationId: string,
  seq: number,
  kind: "user" | "assistant" | "tool_results",
  api: unknown,
  view: StoredView | null,
  model: string | null = null,
  message?: BetaMessage,
  tx: Tx | ReturnType<typeof db> = db(),
): Promise<string> {
  const key = aad.message(userId);
  const [row] = await tx
    .insert(messages)
    .values({
      conversationId,
      userId,
      seq,
      kind,
      apiEnc: encryptJson(api, key),
      viewEnc: view ? encryptJson(view, key) : null,
      model,
      usage: message
        ? {
            input: message.usage.input_tokens,
            output: message.usage.output_tokens,
            cacheRead: message.usage.cache_read_input_tokens ?? 0,
            cacheWrite: message.usage.cache_creation_input_tokens ?? 0,
          }
        : null,
    })
    .returning({ id: messages.id });
  return row!.id;
}

async function insertNotice(userId: string, conversationId: string, seq: number, code: NoticeCode): Promise<void> {
  await db()
    .insert(messages)
    .values({ conversationId, userId, seq, kind: "notice", apiEnc: null, viewEnc: encryptJson({ parts: [{ type: "notice", code }] }, aad.message(userId)) });
}

/** Text blocks become text, tool calls become the card the app rendered; thinking and other blocks are not shown. */
export function viewParts(content: BetaContentBlock[], partsByToolId: Map<string, ViewPart>): ViewPart[] {
  const parts: ViewPart[] = [];
  for (const block of content) {
    if (block.type === "text" && block.text.trim()) parts.push({ type: "text", text: block.text.trim() });
    else if (block.type === "tool_use") {
      const part = partsByToolId.get(block.id);
      if (part) parts.push(part);
    }
  }
  return parts;
}

async function countMessage(userId: string, day: string): Promise<number> {
  const [row] = await db()
    .insert(usageDaily)
    .values({ userId, day, messages: 1 })
    .onConflictDoUpdate({ target: [usageDaily.userId, usageDaily.day], set: { messages: sql`${usageDaily.messages} + 1` } })
    .returning({ messages: usageDaily.messages });
  return row?.messages ?? 1;
}

async function recordUsage(userId: string, day: string, message: BetaMessage): Promise<void> {
  const u = message.usage;
  await db()
    .update(usageDaily)
    .set({
      inputTokens: sql`${usageDaily.inputTokens} + ${u.input_tokens + (u.cache_creation_input_tokens ?? 0)}`,
      outputTokens: sql`${usageDaily.outputTokens} + ${u.output_tokens}`,
      cacheReadTokens: sql`${usageDaily.cacheReadTokens} + ${u.cache_read_input_tokens ?? 0}`,
    })
    .where(and(eq(usageDaily.userId, userId), eq(usageDaily.day, day)));
}

async function buildContext(user: TurnInput["user"], conversationId: string, now: Date) {
  const tz = user.timezone || DEFAULT_TIMEZONE;
  const p = zonedParts(now, tz);
  const [lastCard] = await db()
    .select({ cardEnc: sessionCards.cardEnc })
    .from(sessionCards)
    .where(and(eq(sessionCards.userId, user.id), sql`${sessionCards.conversationId} <> ${conversationId}`))
    .orderBy(desc(sessionCards.createdAt))
    .limit(1);
  const open = await db()
    .select({ textEnc: commitments.textEnc })
    .from(commitments)
    .where(and(eq(commitments.userId, user.id), isNull(commitments.archivedAt)))
    .orderBy(desc(commitments.createdAt))
    .limit(5);
  return {
    nickname: user.nickname ?? "صديقي",
    localDate: localDate(now, tz),
    localTime: `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`,
    weekdayAr: WEEKDAYS_AR[p.weekday]!,
    bringNextTime: lastCard ? decryptJson<SessionCard>(lastCard.cardEnc, aad.card(user.id)).bringNextTime : null,
    openCommitments: open.map((c) => decrypt(c.textEnc, aad.commitment(user.id))),
  };
}

function classifyError(err: unknown): NoticeCode {
  if (err instanceof Anthropic.RateLimitError) return "busy";
  if (err instanceof Anthropic.APIError && (err.status === 529 || err.status === 503)) return "busy";
  return "error";
}

function errorSummary(err: unknown): Record<string, unknown> {
  if (err instanceof Anthropic.APIError) return { name: err.name, status: err.status, requestId: err.requestID };
  if (err instanceof Error) return { name: err.name, message: err.message.slice(0, 200) };
  return { kind: typeof err };
}
