import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { BetaMessage } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { createTestDb, createUser } from "../helpers/db";
import type { Db } from "@/server/db/client";
import { commitments, conversations, messages, sayings, sessionCards } from "@/server/db/schema";
import { loadConversationView, runTurn, startConversation } from "@/server/mentor/engine";
import { setMentorModelForTests, type MentorModel, type ModelRequest } from "@/server/mentor/model";
import type { StreamEvent } from "@/lib/mentor-view";

let t: Awaited<ReturnType<typeof createTestDb>>;
let db: Db;

beforeEach(async () => {
  t = await createTestDb();
  db = t.db;
  setMentorModelForTests(undefined);
});
afterEach(async () => {
  setMentorModelForTests(undefined);
  await t.close();
});

async function turn(user: Awaited<ReturnType<typeof createUser>>, conversationId: string, text: string) {
  const events: StreamEvent[] = [];
  const result = await runTurn({ user, conversationId, text, emit: (e) => events.push(e) });
  return { result, events };
}

describe("mentor turn", () => {
  it("streams a reply and stores the exchange encrypted", async () => {
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    const { result, events } = await turn(user, conv, "السلام عليكم، يومي كان تقيل");

    expect(result).toEqual({ ok: true, closed: false });
    expect(events.filter((e) => e.type === "text").map((e) => (e as { delta: string }).delta).join("")).toContain("سمعتك");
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
    expect(seen[0]!.system[0]!.text).toContain("You are not Dr. Hassan");
  });

  it("shows verified Quran text through the tool, never model-typed", async () => {
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    const { events } = await turn(user, conv, "ذكرني بآية تريحني");
    const part = events.find((e) => e.type === "part");
    expect(part).toMatchObject({ type: "part", part: { type: "quran", quote: { surah: 94, fromAyah: 5, toAyah: 6 } } });
    const view = await loadConversationView(user.id, conv);
    const kinds = view!.messages[1]!.parts.map((p) => p.type);
    expect(kinds).toContain("quran");
    expect(kinds.at(-1)).toBe("text");
  });

  it("cites only approved sayings", async () => {
    const user = await createUser(db);
    await db.insert(sayings).values([
      { text: "مسودة عن الصبر لم تُراجع", sourceBook: "وصيتي", status: "draft", tags: ["صبر"] },
      { text: "الصبر مفتاح الطريق", sourceBook: "وصيتي", sourceDetail: "ص ١٢", status: "approved", approvedAt: new Date(), tags: ["صبر"] },
    ]);
    const conv = await startConversation(user.id);
    const { events } = await turn(user, conv, "عايز حكمة عن الصبر");
    const parts = events.filter((e) => e.type === "part").map((e) => (e as { part: { type: string; saying?: { text: string } } }).part);
    expect(parts).toHaveLength(1);
    expect(parts[0]!.saying!.text).toBe("الصبر مفتاح الطريق");
  });

  it("refers crises to support contacts and continues gently", async () => {
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    const { events } = await turn(user, conv, "بفكر أأذي نفسي");
    expect(events).toContainEqual({ type: "part", part: { type: "support", kind: "crisis" } });
  });

  it("closes the session with a card and commitments, then refuses further messages", async () => {
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    const { result } = await turn(user, conv, "يلا نختم");
    expect(result).toEqual({ ok: true, closed: true });

    const [c] = await db.select().from(conversations).where(eq(conversations.id, conv));
    expect(c!.status).toBe("closed");
    expect(await db.select().from(sessionCards)).toHaveLength(1);
    const cs = await db.select().from(commitments);
    expect(cs).toHaveLength(1);
    expect(cs[0]!.textEnc).not.toContain("أذكار");

    expect((await turn(user, conv, "لسه في حاجة")).result).toEqual({ ok: false, code: "closed" });
  });

  it("carries the last card's 'bring next time' into the next session", async () => {
    const user = await createUser(db);
    const first = await startConversation(user.id);
    await turn(user, first, "نختم");
    const seen: string[] = [];
    setMentorModelForTests({
      id: "spy",
      async run(req) {
        seen.push(JSON.stringify(req.messages[0]));
        return { content: [{ type: "text", text: "أهلًا" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } } as unknown as BetaMessage;
      },
    });
    const second = await startConversation(user.id);
    await turn(user, second, "رجعت");
    expect(seen[0]).toContain("إيه اللي ساعدك تلتزم");
    expect(seen[0]).toContain("أذكار الصباح");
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
            content: [{ type: "tool_use", id: "toolu_1", name: "quote_quran", input: { surah: 500, from_ayah: 1 } }],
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
