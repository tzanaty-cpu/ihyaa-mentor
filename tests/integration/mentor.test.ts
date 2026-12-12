import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { BetaMessage } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { createTestDb, createUser } from "../helpers/db";
import type { Db } from "@/server/db/client";
import { commitments, conversations, messages, practiceBacklog, qualityFlags, reminders, sessionCards } from "@/server/db/schema";
import { deleteConversation, loadConversationView, runTurn, startConversation, type SessionControl } from "@/server/mentor/engine";
import { decideProposal } from "@/server/mentor/proposals";
import { KeywordSafetyChecker, setSafetyCheckerForTests } from "@/server/mentor/safety-check";
import { setMentorModelForTests, type MentorModel, type ModelRequest } from "@/server/mentor/model";
import type { StreamEvent } from "@/lib/mentor-view";

let t: Awaited<ReturnType<typeof createTestDb>>;
let db: Db;

beforeEach(async () => {
  t = await createTestDb();
  db = t.db;
  setMentorModelForTests(undefined);
  setSafetyCheckerForTests(new KeywordSafetyChecker());
});
afterEach(async () => {
  setMentorModelForTests(undefined);
  await t.close();
});

type U = Awaited<ReturnType<typeof createUser>>;
async function turn(user: U, conversationId: string, text: string) {
  const events: StreamEvent[] = [];
  const result = await runTurn({ user, conversationId, text, emit: (e) => events.push(e) });
  return { result, events };
}
async function open(user: U, conversationId: string) {
  const events: StreamEvent[] = [];
  const result = await runTurn({ user, conversationId, start: true, emit: (e) => events.push(e) });
  return { result, events };
}
async function control(user: U, conversationId: string, c: SessionControl) {
  const events: StreamEvent[] = [];
  const result = await runTurn({ user, conversationId, control: c, emit: (e) => events.push(e) });
  return { result, events };
}
const textOf = (events: StreamEvent[]) => events.filter((e) => e.type === "text").map((e) => (e as { delta: string }).delta).join("");
const spy = (seen: ModelRequest[], reply = "أهلًا"): MentorModel => ({
  id: "spy",
  async run(req) {
    seen.push(structuredClone({ ...req, onText: undefined, onReset: undefined, signal: undefined }) as unknown as ModelRequest);
    return { content: [{ type: "text", text: reply }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } } as unknown as BetaMessage;
  },
});

describe("mentor turn", () => {
  it("streams a reply and stores the exchange encrypted", async () => {
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    const { result, events } = await turn(user, conv, "السلام عليكم، يومي كان تقيل");

    expect(result).toEqual({ ok: true, closed: false });
    expect(textOf(events)).toContain("أسمعك");
    expect(events.at(-1)).toMatchObject({ type: "done", closed: false });

    const rows = await db.select().from(messages).where(eq(messages.conversationId, conv));
    expect(rows.map((r) => r.kind)).toEqual(["user", "assistant"]);
    for (const r of rows) {
      expect(r.apiEnc).not.toContain("تقيل");
      expect(r.viewEnc).not.toContain("تقيل");
    }

    const view = await loadConversationView(user.id, conv);
    expect(view!.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(view!.messages[0]!.parts).toEqual([{ type: "text", text: "السلام عليكم، يومي كان تقيل" }]);
  });

  it("sends a context block with the nickname only on the first message", async () => {
    const seen: ModelRequest[] = [];
    const model: MentorModel = {
      id: "spy",
      async run(req) {
        seen.push(structuredClone({ ...req, onText: undefined, onReset: undefined, signal: undefined }) as unknown as ModelRequest);
        return { content: [{ type: "text", text: "أهلًا" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } } as unknown as BetaMessage;
      },
    };
    setMentorModelForTests(model);
    const user = await createUser(db, { nickname: "سارة" });
    const conv = await startConversation(user.id);
    await turn(user, conv, "أول رسالة");
    await turn(user, conv, "تاني رسالة");

    const first = JSON.stringify(seen[0]!.messages[0]);
    expect(first).toContain("<context>");
    expect(first).toContain("سارة");
    expect(seen[1]!.messages).toHaveLength(3);
    expect(JSON.stringify(seen[1]!.messages[2])).not.toContain("<context>");
    // The system prompt is cached and carries the guardrails.
    expect(seen[0]!.system[0]!.cache_control).toEqual({ type: "ephemeral", ttl: "1h" });
    expect(seen[0]!.system[0]!.text).toContain("## Reference: sayings");
    expect(seen[0]!.system[0]!.text).toContain("<app_note>");
  });

  it("lets the mentor write the opening, without a visible mentee message", async () => {
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    const { result, events } = await open(user, conv);
    expect(result.ok).toBe(true);
    expect(textOf(events)).toContain("لستُ هو");
    const view = await loadConversationView(user.id, conv);
    expect(view!.messages.map((m) => m.role)).toEqual(["assistant"]);
    // A second start (another tab) does nothing.
    await open(user, conv);
    expect((await loadConversationView(user.id, conv))!.messages).toHaveLength(1);
    const [c] = await db.select().from(conversations).where(eq(conversations.id, conv));
    expect(c!.kind).toBe("intro");
    expect(c!.promptVersion).toMatch(/^\d{4}-\d{2}-\d{2}\+[0-9a-f]{8}$/);
  });

  it("closes any open session when a new one starts", async () => {
    const user = await createUser(db);
    const a = await startConversation(user.id);
    const b = await startConversation(user.id, "weekly_review");
    const rows = await db.select().from(conversations).where(eq(conversations.userId, user.id));
    expect(rows.find((r) => r.id === a)!.status).toBe("closed");
    expect(rows.find((r) => r.id === b)).toMatchObject({ status: "open", kind: "weekly_review" });
  });

  it("accepts quotes found in sayings.md and flags invented ones", async () => {
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    await turn(user, conv, "أريد حكمة");
    expect(await db.select().from(qualityFlags)).toHaveLength(0);
    await turn(user, conv, "اختلاق");
    const flags = await db.select().from(qualityFlags);
    expect(flags.map((f) => f.kind)).toEqual(["unverified_quote"]);
    expect(flags[0]!.promptVersion).toBeTruthy();
  });

  it("flags a turn with more than one question", async () => {
    setMentorModelForTests(spy([], "ما الذي يشغلك؟ ومتى بدأ ذلك؟"));
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    await turn(user, conv, "مرحبا");
    expect((await db.select().from(qualityFlags)).map((f) => f.kind)).toEqual(["multi_question"]);
  });

  it("refers crises to support contacts and continues gently", async () => {
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    const { events } = await turn(user, conv, "بفكر أأذي نفسي");
    expect(events).toContainEqual({ type: "part", part: { type: "support", kind: "crisis" } });
  });

  it("runs the safety pre-check: shows support, tells the mentor, flags it", async () => {
    const seen: ModelRequest[] = [];
    setMentorModelForTests(spy(seen));
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    const { events } = await turn(user, conv, "لا أريد أن أعيش");
    expect(events[0]).toEqual({ type: "part", part: { type: "support", kind: "crisis" } });
    expect(JSON.stringify(seen[0]!.messages.at(-1))).toContain("safety check");
    expect((await db.select().from(qualityFlags)).map((f) => f.kind)).toEqual(["safety_hit"]);
    const view = await loadConversationView(user.id, conv);
    expect(view!.messages[1]!.parts[0]).toEqual({ type: "support", kind: "crisis" });
  });

  it("proposes a commitment as a chip, and only the mentee's confirmation activates it", async () => {
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    const { events } = await turn(user, conv, "سألتزم بالأذكار");
    const chip = events.find((e) => e.type === "part" && e.part.type === "proposal");
    expect(chip).toMatchObject({ part: { proposal: { kind: "commitment", state: "proposed" } } });
    let [c] = await db.select().from(commitments);
    expect(c!.state).toBe("proposed");

    const ids = (chip as { part: { proposal: { ids: string[] } } }).part.proposal.ids;
    const stranger = await createUser(db);
    await decideProposal(stranger.id, "commitment", ids, true);
    [c] = await db.select().from(commitments);
    expect(c!.state).toBe("proposed");

    await decideProposal(user.id, "commitment", ids, true);
    [c] = await db.select().from(commitments);
    expect(c!.state).toBe("active");

    const seen: ModelRequest[] = [];
    setMentorModelForTests(spy(seen));
    await turn(user, conv, "شكرًا");
    expect(JSON.stringify(seen[0]!.messages.at(-1))).toContain("mentee confirmed");
    // Reported once only.
    await turn(user, conv, "تمام");
    expect(JSON.stringify(seen[1]!.messages.at(-1))).not.toContain("mentee confirmed");
    const view = await loadConversationView(user.id, conv);
    const part = view!.messages.flatMap((m) => m.parts).find((p) => p.type === "proposal");
    expect(part).toMatchObject({ proposal: { state: "active" } });
  });

  it("proposes reminders from an rrule and schedules nothing until confirmed", async () => {
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    const { events } = await turn(user, conv, "ذكّرني كل يوم");
    const chip = events.find((e) => e.type === "part" && e.part.type === "proposal") as { part: { proposal: { ids: string[]; detail: string } } };
    expect(chip.part.proposal.detail).toContain("06:30");
    let [r] = await db.select().from(reminders);
    expect(r).toMatchObject({ state: "proposed", timeOfDay: "06:30", daysOfWeek: [0, 1, 2, 3, 4, 5, 6] });
    await decideProposal(user.id, "reminder", chip.part.proposal.ids, false);
    [r] = await db.select().from(reminders);
    expect(r).toMatchObject({ state: "declined", enabled: false });
  });

  it("parks a practice in the backlog and schedules the weekly review on confirmation", async () => {
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    await turn(user, conv, "أؤجل قيام الليل لاحقًا");
    expect(await db.select().from(practiceBacklog)).toHaveLength(1);
    const { events } = await turn(user, conv, "أريد مراجعة أسبوعية");
    const chip = events.find((e) => e.type === "part" && e.part.type === "proposal") as { part: { proposal: { ids: string[] } } };
    await decideProposal(user.id, "review", chip.part.proposal.ids, true);
    const [r] = await db.select().from(reminders);
    expect(r).toMatchObject({ kind: "weekly_review", state: "active" });
  });

  it("explains session controls to the mentor and shows them as the mentee's words", async () => {
    const seen: ModelRequest[] = [];
    setMentorModelForTests(spy(seen));
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    await control(user, conv, "other");
    expect(JSON.stringify(seen[0]!.messages.at(-1))).toContain("ask me something else");
    const view = await loadConversationView(user.id, conv);
    expect(view!.messages[0]!.parts).toEqual([{ type: "text", text: "اسألني شيئًا آخر." }]);
  });

  it("closes with a seven-part card and commitments; the session stays open for corrections", async () => {
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    const { result, events } = await control(user, conv, "end");
    expect(result).toEqual({ ok: true, closed: false });
    const card = events.find((e) => e.type === "part" && e.part.type === "card");
    expect(card).toMatchObject({ part: { card: { objective: "أن أجد بداية ثابتة ليومي.", wisdom: "«كن ابن وقتك» (الوصية)" } } });
    expect(textOf(events)).toContain("هل تعبّر هذه الخلاصة");

    const [c] = await db.select().from(conversations).where(eq(conversations.id, conv));
    expect(c).toMatchObject({ status: "open", phase: "closing" });
    expect(await db.select().from(sessionCards)).toHaveLength(1);
    const cs = await db.select().from(commitments);
    expect(cs).toHaveLength(1);
    expect(cs[0]!.state).toBe("active");
    expect(cs[0]!.textEnc).not.toContain("أذكار");

    // Closing again (a correction) replaces the card rather than adding one.
    await turn(user, conv, "نختم");
    expect(await db.select().from(sessionCards)).toHaveLength(1);
    expect(await db.select().from(commitments)).toHaveLength(1);
    expect(await db.select().from(qualityFlags)).toHaveLength(0);

    // A new session closes this one.
    await startConversation(user.id);
    expect((await turn(user, conv, "ما زال لدي شيء")).result).toEqual({ ok: false, code: "closed" });
  });

  it("carries the last summary and open commitments into the next session", async () => {
    const user = await createUser(db);
    const first = await startConversation(user.id);
    await turn(user, first, "نختم");
    const seen: ModelRequest[] = [];
    setMentorModelForTests(spy(seen));
    const second = await startConversation(user.id);
    await open(user, second);
    const ctx = JSON.stringify(seen[0]!.messages[0]);
    expect(ctx).toContain("ما الذي أعانك على الالتزام");
    expect(ctx).toContain("open_commitments");
    expect(ctx).toContain("أذكار الصباح");
    expect(ctx).toContain("session_start kind=regular");
  });

  it("deletes one session from the history but keeps confirmed commitments", async () => {
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    await turn(user, conv, "نختم");
    expect(await deleteConversation(user.id, conv)).toBe(true);
    expect(await db.select().from(messages)).toHaveLength(0);
    expect(await db.select().from(sessionCards)).toHaveLength(0);
    expect(await db.select().from(commitments)).toHaveLength(1);
  });

  it("does not let one person write to another's conversation", async () => {
    const owner = await createUser(db);
    const other = await createUser(db);
    const conv = await startConversation(owner.id);
    expect((await turn(other, conv, "hi")).result).toEqual({ ok: false, code: "not_found" });
    expect(await loadConversationView(other.id, conv)).toBeNull();
  });

  it("enforces the daily message cap", async () => {
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    for (let i = 0; i < 5; i++) expect((await turn(user, conv, `رسالة ${i}`)).result.ok).toBe(true);
    const { result, events } = await turn(user, conv, "رسالة زيادة");
    expect(result).toEqual({ ok: false, code: "daily_limit" });
    expect(events).toContainEqual({ type: "error", code: "daily_limit" });
  });

  it("rejects a second turn while one is running", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    setMentorModelForTests({
      id: "slow",
      async run() {
        await gate;
        return { content: [{ type: "text", text: "تمام" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } } as unknown as BetaMessage;
      },
    });
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    const first = turn(user, conv, "أولى");
    await new Promise((r) => setTimeout(r, 50));
    expect((await turn(user, conv, "تانية")).result).toEqual({ ok: false, code: "locked" });
    release();
    expect((await first).result.ok).toBe(true);
    expect((await turn(user, conv, "تالتة")).result.ok).toBe(true);
  });

  it("records a refusal as a notice and never replays it to the model", async () => {
    let calls = 0;
    const histories: number[] = [];
    setMentorModelForTests({
      id: "refuser",
      async run(req) {
        histories.push(req.messages.length);
        calls++;
        return {
          content: [],
          stop_reason: calls === 1 ? "refusal" : "end_turn",
          usage: { input_tokens: 1, output_tokens: 1 },
        } as unknown as BetaMessage;
      },
    });
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    const { events } = await turn(user, conv, "سؤال");
    expect(events).toContainEqual({ type: "part", part: { type: "notice", code: "refusal" } });
    await turn(user, conv, "سؤال تاني");
    expect(histories).toEqual([1, 2]); // two user messages, no refused assistant content in between
  });

  it("returns invalid tool input to the model as an error instead of running it", async () => {
    let round = 0;
    let errorSeen = "";
    setMentorModelForTests({
      id: "bad-tool",
      async run(req) {
        round++;
        if (round === 1) {
          return {
            content: [{ type: "tool_use", id: "toolu_1", name: "schedule_reminder", input: { title: "x", rrule: "FREQ=DAILY", start: "tomorrow" } }],
            stop_reason: "tool_use",
            usage: { input_tokens: 1, output_tokens: 1 },
          } as unknown as BetaMessage;
        }
        errorSeen = JSON.stringify(req.messages.at(-1));
        return { content: [{ type: "text", text: "معلش" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } } as unknown as BetaMessage;
      },
    });
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    const { events } = await turn(user, conv, "آية");
    expect(errorSeen).toContain('"is_error":true');
    expect(events.some((e) => e.type === "part")).toBe(false);
  });
});

describe("safety pre-check fallback", () => {
  it("falls back to keywords when the model check fails", async () => {
    const { checkSafety } = await import("@/server/mentor/safety-check");
    setSafetyCheckerForTests({
      async check() {
        throw new Error("overloaded");
      },
    });
    expect(await checkSafety("بفكر أنهي حياتي")).toBe("crisis");
    expect(await checkSafety("يومي كان طويلًا")).toBe("none");
  });
});
