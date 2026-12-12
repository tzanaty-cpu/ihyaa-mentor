import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { and, asc, desc, eq, isNull, lt, ne, or, sql } from "drizzle-orm";
import type {
  BetaContentBlock,
  BetaContentBlockParam,
  BetaMessage,
  BetaMessageParam,
  BetaToolResultBlockParam,
  BetaToolUseBlock,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { normalizeCard, type ChatMessageView, type NoticeCode, type StreamEvent, type ViewPart } from "@/lib/mentor-view";
import { DEFAULT_TIMEZONE, localDate, zonedParts } from "@/lib/time";
import type { SupportKind } from "@content/safety";
import { db } from "@/server/db/client";
import {
  commitments,
  conversations,
  messages,
  practiceBacklog,
  qualityFlags,
  sessionCards,
  usageDaily,
  users,
  type User,
} from "@/server/db/schema";
import { env } from "@/server/env";
import { logger } from "@/server/logger";
import { aad, decrypt, decryptJson, encryptJson } from "@/server/security/crypto";
import { executeTool } from "./execute-tools";
import { mentorModel } from "./model";
import {
  appNote,
  approvedSayingsBlock,
  contextBlock,
  libraryBlock,
  passageTexts,
  promptVersion,
  refsIn,
  sayingsText,
  systemBlocks,
  type ConversationContext,
} from "./prompt";
import { checkTurn, corpusOf, isVerifiedQuote, type Flag } from "./quality";
import { libraryTerms } from "@/server/library/terms";
import { noteRetrieval, searchPassages } from "@/server/library/search";
import { expandQuery } from "@/server/library/query-expander";
import { listApprovedSayings } from "@/server/content/sayings";
import { takeDecisionNotes } from "./proposals";
import { checkSafety, type SafetyLabel } from "./safety-check";
import { mentorTools } from "./tools";

export const MAX_USER_MESSAGE_CHARS = 4000;
const TURN_LOCK_SECONDS = 180;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export type MenteeProfile = Pick<User, "id" | "nickname" | "timezone" | "language" | "register" | "spiritualPref">;
export type SessionKind = "intro" | "regular" | "weekly_review";

// ---------------------------------------------------------------------------
// Conversations

/** Starts a session. Any session still open is closed first, so there is one current session. */
export async function startConversation(userId: string, kind?: SessionKind): Promise<string> {
  const [user] = await db().select({ language: users.language }).from(users).where(eq(users.id, userId)).limit(1);
  const version = await promptVersion();
  return db().transaction(async (tx) => {
    await tx
      .update(conversations)
      .set({ status: "closed", closedAt: new Date() })
      .where(and(eq(conversations.userId, userId), eq(conversations.status, "open")));
    const previous = await tx.$count(conversations, eq(conversations.userId, userId));
    const [row] = await tx
      .insert(conversations)
      .values({ userId, kind: kind ?? (previous === 0 ? "intro" : "regular"), promptVersion: version, language: user?.language ?? "ar" })
      .returning({ id: conversations.id });
    return row!.id;
  });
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

export async function listConversations(userId: string, limit = 100) {
  const rows = await db()
    .select({
      id: conversations.id,
      status: conversations.status,
      kind: conversations.kind,
      objectiveEnc: conversations.objectiveEnc,
      createdAt: conversations.createdAt,
      updatedAt: conversations.updatedAt,
    })
    .from(conversations)
    .where(eq(conversations.userId, userId))
    .orderBy(desc(conversations.updatedAt))
    .limit(limit);
  return rows.map(({ objectiveEnc, ...r }) => ({ ...r, objective: objectiveEnc ? decrypt(objectiveEnc, aad.message(userId)) : null }));
}

/** Deletes one session with its messages and card; commitments made in it stay, unlinked. */
export async function deleteConversation(userId: string, conversationId: string): Promise<boolean> {
  const rows = await db()
    .delete(conversations)
    .where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)))
    .returning({ id: conversations.id });
  return rows.length > 0;
}

type StoredView = { parts: ViewPart[] };

/** The session as the mentee sees it: assistant rows between two mentee messages merge into one bubble. */
export async function loadConversationView(
  userId: string,
  conversationId: string,
): Promise<{ status: "open" | "closed"; kind: SessionKind; createdAt: Date; messages: ChatMessageView[] } | null> {
  const [conv] = await db()
    .select({ status: conversations.status, kind: conversations.kind, createdAt: conversations.createdAt })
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
    const parts = view.parts.map((p) => (p.type === "card" ? { ...p, card: normalizeCard(p.card) } : p));
    if (row.kind === "user") {
      out.push({ id: row.id, role: "user", parts, createdAt: row.createdAt.toISOString() });
      continue;
    }
    const prev = out.at(-1);
    if (prev?.role === "assistant") {
      prev.parts.push(...parts);
      prev.id = row.id; // reports point at the latest row of the bubble
    } else {
      out.push({ id: row.id, role: "assistant", parts: [...parts], createdAt: row.createdAt.toISOString() });
    }
  }
  return { status: conv.status, kind: conv.kind, createdAt: conv.createdAt, messages: await withProposalStates(userId, out) };
}

/** Proposal chips show their current state (confirmed, declined, or waiting). */
async function withProposalStates(userId: string, view: ChatMessageView[]): Promise<ChatMessageView[]> {
  const { proposalStates } = await import("./proposal-state");
  const ids = view.flatMap((m) => m.parts.flatMap((p) => (p.type === "proposal" ? p.proposal.ids : [])));
  if (ids.length === 0) return view;
  const states = await proposalStates(userId, ids);
  for (const m of view)
    for (const p of m.parts) if (p.type === "proposal") p.proposal.state = states.get(p.proposal.ids[0]!) ?? p.proposal.state;
  return view;
}

// ---------------------------------------------------------------------------
// One turn

export type TurnInput = {
  user: MenteeProfile;
  conversationId: string;
  /** The mentee's message; omit with `start: true` to have the mentor open the session. */
  text?: string;
  start?: boolean;
  /** A session control pressed by the mentee: shown as their message, explained to the mentor in an app note. */
  control?: SessionControl;
  emit: (event: StreamEvent) => void;
  signal?: AbortSignal;
  now?: Date;
};

export type SessionControl = "end" | "other";

/** What the mentee sees in their bubble, and what the mentor is told. */
export const CONTROLS: Record<SessionControl, { ar: string; en: string; note: string }> = {
  end: {
    ar: "أريد أن ننهي الجلسة ونلخّصها.",
    en: "I'd like to end and summarise the session.",
    note: "the mentee pressed 'end and summarise'. Move to the closing now: call close_session with the seven parts, then say farewell.",
  },
  other: {
    ar: "اسألني شيئًا آخر.",
    en: "Ask me something else.",
    note: "the mentee pressed 'ask me something else'. Leave the current question without pressing, and offer one different angle on the same objective.",
  },
};

export type TurnResult = { ok: true; closed: boolean } | { ok: false; code: NoticeCode | "not_found" | "closed" | "locked" | "invalid" };

const SAFETY_SUPPORT: Record<Exclude<SafetyLabel, "none">, SupportKind> = { crisis: "crisis", abuse: "family", medical_emergency: "health" };

export async function runTurn(input: TurnInput): Promise<TurnResult> {
  const { user, conversationId, emit } = input;
  const control = input.control ? CONTROLS[input.control] : null;
  const text = control ? (user.language === "en" ? control.en : control.ar) : (input.text ?? "").trim();
  if (!input.start && (!text || text.length > MAX_USER_MESSAGE_CHARS)) return { ok: false, code: "invalid" };
  const now = input.now ?? new Date();
  const e = env();

  const lock = await acquireTurnLock(user.id, conversationId, now);
  if (lock !== "ok") return { ok: false, code: lock };

  try {
    const [conv] = await db()
      .select({ kind: conversations.kind, language: conversations.language, promptVersion: conversations.promptVersion })
      .from(conversations)
      .where(eq(conversations.id, conversationId));
    const history = await loadApiHistory(user.id, conversationId);
    if (input.start && history.messages.length > 0) return { ok: true, closed: false }; // already opened (e.g. a second tab)

    const day = localDate(now, user.timezone || DEFAULT_TIMEZONE);
    const used = await countMessage(user.id, day);
    if (used > e.MENTOR_DAILY_MESSAGE_LIMIT) {
      emit({ type: "error", code: "daily_limit" });
      return { ok: false, code: "daily_limit" };
    }
    let seq = history.nextSeq;

    // Build the mentee's turn: context on the first message, app notes, then their words.
    const userContent: BetaContentBlockParam[] = [];
    if (history.messages.length === 0) {
      userContent.push({ type: "text", text: contextBlock(await buildContext(user, conversationId, conv?.kind ?? "regular", now)) });
    }
    const notes: string[] = [];
    if (input.start) notes.push(`session_start kind=${conv?.kind ?? "regular"}`);
    if (control) notes.push(control.note);
    for (const n of await takeDecisionNotes(user.id, conversationId)) notes.push(n);
    if (conv && conv.language !== user.language) {
      notes.push(`the mentee switched the language to ${user.language === "en" ? "English" : "Arabic"}; answer in it from now on`);
      await db().update(conversations).set({ language: user.language }).where(eq(conversations.id, conversationId));
    }

    // Library search words, prepared alongside the safety check (both read only this message).
    const libraryTurn = !input.start && !control;
    const expansion = libraryTurn ? expandQuery(text, lastMentorText(history.messages), input.signal) : Promise.resolve([]);

    let safety: SafetyLabel = "none";
    if (!input.start && !control) {
      safety = await checkSafety(text, input.signal);
      if (safety !== "none") {
        notes.push(
          `safety check: this message may signal ${safety.replace("_", " ")}. Pause mentoring and respond with direct care per MENTOR.md. Verified contacts are already on screen; do not write numbers.`,
        );
      }
    }
    if (notes.length) userContent.push({ type: "text", text: appNote(notes.join("\n")) });

    // Passages from his books for this message (not for openings, controls or a safety turn).
    const earlier = history.messages
      .filter((m) => m.role === "user")
      .map(userText)
      .join("\n");
    if (!input.start && !control && safety === "none") {
      const passages = await retrieve(text, await expansion, lastMentorText(history.messages), refsIn(earlier));
      if (passages.length) userContent.push({ type: "text", text: libraryBlock(passages) });
    }
    if (!input.start) userContent.push({ type: "text", text });

    const apiMessages: BetaMessageParam[] = [...history.messages, { role: "user", content: userContent }];
    // An opening turn is invisible to the mentee (view null): the mentor speaks first.
    await insertRow(user.id, conversationId, seq++, "user", userContent, input.start ? null : { parts: [{ type: "text", text }] });

    if (safety !== "none") {
      const part: ViewPart = { type: "support", kind: SAFETY_SUPPORT[safety] };
      await insertViewOnly(user.id, conversationId, seq++, part);
      emit({ type: "part", part });
      await flag(user.id, conversationId, null, conv?.promptVersion ?? null, [{ kind: "safety_hit", detail: safety }]);
    }

    // Quotable: sayings.md plus sayings the reviewer approved in the app.
    const md = await sayingsText();
    const mdLetters = corpusOf(md);
    const approved = await listApprovedSayings();
    const extraSayings = approved.filter((a) => !isVerifiedQuote(a.text, mdLetters));
    const system = await systemBlocks(approvedSayingsBlock(extraSayings));
    const corpus = corpusOf([md, ...approved.map((a) => a.text)].join("\n"));
    const given = passageTexts([earlier, ...userContent.map((b) => (b.type === "text" ? b.text : ""))].join("\n"));
    const model = mentorModel();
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

      const visibleText = textOf(message.content);

      if (toolUses.length === 0) {
        lastAssistantId = await insertRow(user.id, conversationId, seq++, "assistant", message.content, { parts: viewParts(message.content, new Map()) }, model.id, message);
        apiMessages.push({ role: "assistant", content: message.content as BetaContentBlockParam[] });
        await flag(user.id, conversationId, lastAssistantId, conv?.promptVersion ?? null, checkTurn(visibleText, corpus, given));
        if (message.stop_reason === "max_tokens") emit({ type: "part", part: { type: "notice", code: "truncated" } });
        break;
      }

      const results: BetaToolResultBlockParam[] = [];
      const partsByToolId = new Map<string, ViewPart>();
      const toolFlags: Flag[] = [];
      for (const block of toolUses) {
        const outcome = await executeTool(block, { userId: user.id, conversationId, timezone: user.timezone || DEFAULT_TIMEZONE });
        results.push(outcome.result);
        if (outcome.part) {
          partsByToolId.set(block.id, outcome.part);
          emit({ type: "part", part: outcome.part });
        }
        if (outcome.checkText) toolFlags.push(...checkTurn(outcome.checkText, corpus).filter((f) => f.kind === "unverified_quote"));
      }

      lastAssistantId = await db().transaction(async (tx) => {
        const id = await insertRow(user.id, conversationId, seq++, "assistant", message.content, { parts: viewParts(message.content, partsByToolId) }, model.id, message, tx);
        await insertRow(user.id, conversationId, seq++, "tool_results", results, null, null, undefined, tx);
        return id;
      });
      await flag(user.id, conversationId, lastAssistantId, conv?.promptVersion ?? null, [...(visibleText ? checkTurn(visibleText, corpus, given) : []), ...toolFlags]);
      apiMessages.push({ role: "assistant", content: message.content as BetaContentBlockParam[] });
      apiMessages.push({ role: "user", content: results });
    }

    await db().update(conversations).set({ updatedAt: new Date() }).where(eq(conversations.id, conversationId));
    emit({ type: "done", messageId: lastAssistantId, closed: false });
    return { ok: true, closed: false };
  } finally {
    await db().update(conversations).set({ turnLockUntil: null }).where(eq(conversations.id, conversationId));
  }
}

// ---------------------------------------------------------------------------
// Helpers

function userText(m: BetaMessageParam): string {
  if (typeof m.content === "string") return m.content;
  return (m.content ?? []).map((b) => (b.type === "text" ? b.text : "")).join("\n");
}

function lastMentorText(messages: BetaMessageParam[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (m.role !== "assistant" || !Array.isArray(m.content)) continue;
    const t = m.content
      .map((b) => (b.type === "text" ? b.text : ""))
      .join(" ")
      .trim();
    if (t) return t;
  }
  return "";
}

/**
 * Up to three passages for the mentee's message, searched with its words and
 * the expander's keywords in the books' vocabulary. A short reply with no
 * keywords ("yes", "go on") borrows terms from the mentor's last turn. The
 * library is an aid: if search fails, the turn goes on without it.
 */
async function retrieve(text: string, keywords: string[], mentorText: string, seen: string[]) {
  try {
    const own = libraryTerms(text, 12);
    const query = own.length >= 3 || keywords.length ? text : `${text} ${mentorText}`;
    const passages = await searchPassages(query, { limit: 3, excludeRefs: seen, extra: keywords });
    await noteRetrieval(passages.map((p) => p.id));
    return passages;
  } catch (err) {
    logger.warn({ event: "library.search_failed", err: errorSummary(err) }, "library search failed");
    return [];
  }
}

function textOf(content: BetaContentBlock[]): string {
  return content
    .filter((b) => b.type === "text")
    .map((b) => (b as { text: string }).text)
    .join("\n")
    .trim();
}

async function flag(userId: string, conversationId: string, messageId: string | null, version: string | null, flags: Flag[] | { kind: "safety_hit"; detail: string }[]) {
  if (flags.length === 0) return;
  await db()
    .insert(qualityFlags)
    .values(flags.map((f) => ({ userId, conversationId, messageId, kind: f.kind, detail: f.detail, promptVersion: version })));
  logger.info({ event: "mentor.quality_flags", conversationId, kinds: flags.map((f) => f.kind) }, "quality flags");
}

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

/** A row the mentee sees but the model never replays (notices, the safety panel). */
async function insertViewOnly(userId: string, conversationId: string, seq: number, part: ViewPart): Promise<void> {
  await db()
    .insert(messages)
    .values({ conversationId, userId, seq, kind: "notice", apiEnc: null, viewEnc: encryptJson({ parts: [part] }, aad.message(userId)) });
}

async function insertNotice(userId: string, conversationId: string, seq: number, code: NoticeCode): Promise<void> {
  await insertViewOnly(userId, conversationId, seq, { type: "notice", code });
}

/** Text blocks become text, tool calls become what the app rendered; thinking and other blocks are not shown. */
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

async function buildContext(user: MenteeProfile, conversationId: string, kind: SessionKind, now: Date): Promise<ConversationContext> {
  const tz = user.timezone || DEFAULT_TIMEZONE;
  const p = zonedParts(now, tz);
  const [lastCard] = await db()
    .select({ cardEnc: sessionCards.cardEnc, createdAt: sessionCards.createdAt })
    .from(sessionCards)
    .where(and(eq(sessionCards.userId, user.id), ne(sessionCards.conversationId, conversationId)))
    .orderBy(desc(sessionCards.createdAt))
    .limit(1);
  const open = await db()
    .select({ textEnc: commitments.textEnc, dueText: commitments.dueText })
    .from(commitments)
    .where(and(eq(commitments.userId, user.id), eq(commitments.state, "active"), isNull(commitments.archivedAt)))
    .orderBy(desc(commitments.createdAt))
    .limit(10);
  const backlog = await db()
    .select({ textEnc: practiceBacklog.textEnc })
    .from(practiceBacklog)
    .where(and(eq(practiceBacklog.userId, user.id), isNull(practiceBacklog.startedAt)))
    .orderBy(asc(practiceBacklog.position))
    .limit(10);
  const [agendaRow] = await db().select({ enc: users.reviewAgendaEnc }).from(users).where(eq(users.id, user.id));
  const agenda = agendaRow?.enc ? (JSON.parse(decrypt(agendaRow.enc, aad.review(user.id))) as string[]) : [];

  return {
    name: user.nickname ?? "",
    language: user.language,
    register: user.register,
    spiritual: user.spiritualPref,
    timezone: tz,
    today: `${WEEKDAYS[p.weekday]} ${localDate(now, tz)} ${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`,
    kind,
    lastSummary: lastCard
      ? { ...normalizeCard(decryptJson(lastCard.cardEnc, aad.card(user.id))), date: localDate(lastCard.createdAt, tz) }
      : null,
    openCommitments: open.map((c) => ({ text: decrypt(c.textEnc, aad.commitment(user.id)), due: c.dueText })),
    backlog: backlog.map((b) => decrypt(b.textEnc, aad.commitment(user.id))),
    reviewAgenda: agenda,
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
