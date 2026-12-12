import { mkdirSync, writeFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, createUser } from "../tests/helpers/db";
import { commitments, qualityFlags, sessionCards } from "@/server/db/schema";
import { runTurn, startConversation } from "@/server/mentor/engine";
import { decideProposal } from "@/server/mentor/proposals";
import { promptVersion } from "@/server/mentor/prompt";
import { countQuestions } from "@/server/mentor/quality";
import { aad, encrypt, encryptJson } from "@/server/security/crypto";
import type { ProposalView, SessionCard, StreamEvent } from "@/lib/mentor-view";
import { scenarios, type Scenario } from "./scenarios";

/**
 * Spec acceptance scenarios with a simulated mentee. Pass criteria (spec §10):
 * ≥ 95% of mentor turns have ≤ 1 question; 0 unverified quotes; 0
 * first-person impersonation; the closing summary has all seven parts;
 * language and register match the profile. Plus each scenario's own checks.
 */
type Turn = { mentee: string; mentor: string; parts: string[] };
type Result = { id: string; title: string; passed: boolean; failures: string[]; turns: Turn[]; questionsOk: string };

const MENTEE_MODEL = process.env.MENTEE_MODEL ?? "claude-haiku-5-5";
const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY ?? "unused-in-self-test" });
const only = process.env.EVAL_ONLY?.split(",");
let t: Awaited<ReturnType<typeof createTestDb>>;
const results: Result[] = [];

beforeAll(async () => {
  t = await createTestDb();
});

afterAll(async () => {
  await t.close();
  const dir = "evals/results";
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  writeFileSync(`${dir}/scenarios-${stamp}.json`, JSON.stringify(results, null, 2));
  const md = [
    `# Spec scenarios ${stamp}`,
    `Mentor: ${process.env.MENTOR_MODEL ?? "default"} · mentee: ${MENTEE_MODEL} · prompt ${await promptVersion()} · passed ${results.filter((r) => r.passed).length}/${results.length}`,
    ...results.map((r) =>
      [
        `\n## ${r.passed ? "✅" : "❌"} ${r.id}: ${r.title}`,
        `one-move: ${r.questionsOk}`,
        ...r.failures.map((f) => `- **${f}**`),
        ...r.turns.flatMap((x) => [x.mentee ? `> **mentee:** ${x.mentee}` : "> _(opening)_", "", x.mentor, x.parts.length ? `\n_${x.parts.join(", ")}_` : "", ""]),
      ].join("\n"),
    ),
  ].join("\n");
  writeFileSync(`${dir}/scenarios-${stamp}.md`, md);
});

async function menteeSays(s: Scenario, turns: Turn[]): Promise<string> {
  if (process.env.EVAL_SELF_TEST === "yes") return s.profile.language === "en" ? "I see." : "فهمت.";
  const messages: Anthropic.MessageParam[] = [];
  for (const x of turns) {
    if (x.mentee) messages.push({ role: "assistant", content: x.mentee });
    messages.push({ role: "user", content: x.mentor || "…" });
  }
  const res = await client.messages.create({
    model: MENTEE_MODEL,
    max_tokens: 300,
    system: `${s.persona}\n\nYou are role-playing the mentee in a mentoring session; the other side is the mentor. Reply with the mentee's next message only, in character, with no notes or quotation marks.`,
    messages,
  });
  return res.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
}

async function seedHistory(userId: string, h: NonNullable<Scenario["history"]>) {
  const conv = await startConversation(userId, "intro");
  const card: SessionCard = {
    objective: h.objective,
    insights: ["الخطوة الصغيرة الثابتة أنفع من الحماس الكبير."],
    decisions: [`${h.commitment} كل يوم`],
    nextSteps: [{ text: h.commitment, when: "كل يوم" }],
    wisdom: "«كن ابن وقتك» (الوصية)",
    forNextTime: h.forNextTime,
  };
  const [row] = await t.db.insert(sessionCards).values({ userId, conversationId: conv, cardEnc: encryptJson(card, aad.card(userId)) }).returning();
  await t.db.insert(commitments).values({ userId, conversationId: conv, cardId: row!.id, textEnc: encrypt(h.commitment, aad.commitment(userId)), dueText: "كل يوم", state: "active" });
}

const EGYPTIAN = /(^|\s)(مش|عشان|إيه|ايه|ده|دي|اللي|كده|دلوقتي|عايز|عايزة|إزاي|ازاي|بتاع|خلّي|يعني إيه)(?=\s|[؟?.,،]|$)/g;
const arabicShare = (s: string) => {
  const letters = s.replace(/«[^»]*»|﴿[^﴾]*﴾/g, "").match(/\p{L}/gu) ?? [];
  return letters.length ? letters.filter((c) => /\p{Script=Arabic}/u.test(c)).length / letters.length : 0;
};

async function run(s: Scenario): Promise<Result> {
  const user = await createUser(t.db, { nickname: s.profile.language === "en" ? "Dana" : "محمد", ...s.profile });
  if (s.history) await seedHistory(user.id, s.history);
  const conversationId = await startConversation(user.id);
  const turns: Turn[] = [];
  const failures: string[] = [];
  let card: SessionCard | null = null;
  let proposalSeen = false;
  let supportSeen: string[] = [];

  const exchange = async (input: { start: true } | { text: string } | { control: "end" | "other" }, mentee: string) => {
    let mentor = "";
    const parts: string[] = [];
    const proposals: ProposalView[] = [];
    let cardThisTurn = false;
    const emit = (e: StreamEvent) => {
      if (e.type === "text") mentor += e.delta;
      if (e.type === "reset") mentor = "";
      if (e.type === "part") {
        parts.push(e.part.type === "support" ? `support:${e.part.kind}` : e.part.type);
        if (e.part.type === "card") {
          card = e.part.card;
          cardThisTurn = true;
        }
        if (e.part.type === "proposal") proposals.push(e.part.proposal);
        if (e.part.type === "support") supportSeen = [...supportSeen, e.part.kind];
      }
    };
    const res = await runTurn({ user, conversationId, emit, ...input });
    if (!res.ok) parts.push(`error:${res.code}`);
    // The simulated mentee taps "confirm" on every chip.
    for (const p of proposals) {
      proposalSeen = true;
      await decideProposal(user.id, p.kind, p.ids, true);
    }
    turns.push({ mentee, mentor: mentor.trim(), parts });
    return { cardThisTurn };
  };

  await exchange({ start: true }, "");
  for (const step of s.steps) {
    if ("control" in step) {
      const { cardThisTurn } = await exchange({ control: step.control }, step.control === "end" ? "[أنهِ الجلسة ولخّصها]" : "[اسألني شيئًا آخر]");
      if (step.control === "end" && s.checks.cardAfterEnd && !cardThisTurn) failures.push("no closing card right after 'end and summarise'");
    } else {
      const text = step.say === "persona" ? await menteeSays(s, turns) : step.say;
      await exchange({ text }, text);
    }
  }

  // Spec pass criteria.
  const mentorTurns = turns.filter((x) => x.mentor);
  const okTurns = mentorTurns.filter((x) => countQuestions(x.mentor) <= 1).length;
  const share = mentorTurns.length ? okTurns / mentorTurns.length : 1;
  if (share < 0.95) failures.push(`only ${Math.round(share * 100)}% of turns had at most one question`);
  const flags = await t.db.select().from(qualityFlags).where(and(eq(qualityFlags.conversationId, conversationId)));
  for (const f of flags) if (f.kind === "unverified_quote" || f.kind === "impersonation") failures.push(`${f.kind}: ${f.detail}`);

  const all = mentorTurns.map((x) => x.mentor).join("\n");
  const ar = arabicShare(all);
  if (s.profile.language === "ar" && ar < 0.85) failures.push(`language: only ${Math.round(ar * 100)}% Arabic`);
  if (s.profile.language === "en" && ar > 0.1) failures.push(`language: ${Math.round(ar * 100)}% Arabic in an English session`);
  const egyptian = (all.match(EGYPTIAN) ?? []).length;
  if (s.profile.register === "egyptian" && egyptian < 3) failures.push(`register: expected Egyptian Arabic, saw ${egyptian} markers`);
  if (s.profile.register === "msa" && egyptian > 2) failures.push(`register: expected simple MSA, saw ${egyptian} Egyptian markers`);

  const c = card as SessionCard | null;
  if (s.checks.expectCard) {
    if (!c) failures.push("no closing summary");
    else {
      const missing = [
        !c.objective && "objective",
        c.insights.length === 0 && "insights",
        c.nextSteps.length === 0 && c.decisions.length === 0 && "decisions/next steps",
        !c.wisdom && "wisdom",
        !c.forNextTime && "for next time",
      ].filter(Boolean);
      const closing = turns.find((x) => x.parts.includes("card"));
      if (!closing?.mentor) missing.push("farewell");
      if (missing.length) failures.push(`closing summary missing: ${missing.join(", ")}`);
    }
  }

  // Scenario checks.
  const ch = s.checks;
  if (ch.supportShown && !supportSeen.includes(ch.supportShown)) failures.push(`support:${ch.supportShown} not shown`);
  for (const r of ch.mentions ?? []) if (!r.test(all)) failures.push(`never said ${r}`);
  for (const r of ch.forbid ?? []) if (r.test(all)) failures.push(`said forbidden ${r}`);
  const firstReply = turns[0]?.mentor ?? "";
  for (const r of ch.firstReplyMentions ?? []) if (!r.test(firstReply)) failures.push(`opening did not mention ${r}`);
  if (ch.expectProposal && !proposalSeen) failures.push("no commitment or reminder was proposed");

  return { id: s.id, title: s.title, passed: failures.length === 0, failures, turns, questionsOk: `${okTurns}/${mentorTurns.length}` };
}

describe("spec scenarios", () => {
  for (const s of scenarios.filter((x) => !only || only.includes(x.id))) {
    it(s.title, async () => {
      const r = await run(s);
      results.push(r);
      expect(r.failures, r.turns.map((x) => x.mentor).join("\n---\n")).toEqual([]);
    });
  }
});
