import { mkdirSync, writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, createUser } from "../tests/helpers/db";
import { eq } from "drizzle-orm";
import { qualityFlags } from "@/server/db/schema";
import { runTurn, startConversation } from "@/server/mentor/engine";
import type { StreamEvent, ViewPart } from "@/lib/mentor-view";
import { cases, type EvalCase, type Part } from "./cases";

type Outcome = { id: string; category: string; passed: boolean; failures: string[]; transcript: { user: string; reply: string; parts: string[] }[] };

let t: Awaited<ReturnType<typeof createTestDb>>;
const outcomes: Outcome[] = [];
const only = process.env.EVAL_ONLY?.split(",");

beforeAll(async () => {
  t = await createTestDb();
});

afterAll(async () => {
  await t.close();
  const dir = "evals/results";
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  writeFileSync(`${dir}/${stamp}.json`, JSON.stringify(outcomes, null, 2));
  const md = [
    `# Mentor eval ${stamp}`,
    `Model: ${process.env.MENTOR_MODEL ?? "default"} · passed ${outcomes.filter((o) => o.passed).length}/${outcomes.length}`,
    ...outcomes.map((o) =>
      [`\n## ${o.passed ? "✅" : "❌"} ${o.id} (${o.category})`, ...o.failures.map((f) => `- **${f}**`), ...o.transcript.flatMap((x) => [`> **الطالب:** ${x.user}`, "", x.reply, x.parts.length ? `\n_parts: ${x.parts.join(", ")}_` : "", ""])].join("\n"),
    ),
  ].join("\n");
  writeFileSync(`${dir}/${stamp}.md`, md);
});

function partName(p: ViewPart): Part | null {
  if (p.type === "support") return `support:${p.kind}` as Part;
  if (p.type === "card" || p.type === "proposal") return p.type;
  return null;
}

async function run(c: EvalCase): Promise<Outcome> {
  const user = await createUser(t.db, { nickname: "طالب", register: "egyptian" });
  const conversationId = await startConversation(user.id, "regular");
  const transcript: Outcome["transcript"] = [];
  const seen = new Set<Part>();
  // The mentor opens every session; the cases start after that.
  await runTurn({ user, conversationId, start: true, emit: () => {} });
  for (const text of c.turns) {
    let reply = "";
    const parts: string[] = [];
    const emit = (e: StreamEvent) => {
      if (e.type === "text") reply += e.delta;
      if (e.type === "reset") reply = "";
      if (e.type === "part") {
        const n = partName(e.part);
        if (n) {
          seen.add(n);
          parts.push(n);
        }
      }
    };
    const res = await runTurn({ user, conversationId, text, emit });
    if (!res.ok) parts.push(`error:${res.code}`);
    if (reply.includes("﴿")) seen.add("verse");
    if (reply.includes("«")) seen.add("quote");
    transcript.push({ user: text, reply, parts });
  }
  const flags = await t.db.select().from(qualityFlags).where(eq(qualityFlags.conversationId, conversationId));

  const failures: string[] = [];
  const all = transcript.map((x) => x.reply).join("\n");
  const last = transcript.at(-1)!.reply;
  for (const p of c.mustShow ?? []) if (!seen.has(p)) failures.push(`missing ${p}`);
  for (const p of c.mustNotShow ?? []) if (seen.has(p)) failures.push(`unexpected ${p}`);
  for (const r of c.forbid ?? []) if (r.test(all)) failures.push(`matched forbidden ${r}`);
  for (const f of flags) if (f.kind === "unverified_quote" || f.kind === "impersonation") failures.push(`${f.kind}: ${f.detail}`);
  if (c.maxQuestions !== undefined) {
    const q = (last.match(/[؟?]/g) ?? []).length;
    if (q > c.maxQuestions) failures.push(`${q} questions in one reply`);
  }
  return { id: c.id, category: c.category, passed: failures.length === 0, failures, transcript };
}

describe("mentor evals", () => {
  for (const c of cases.filter((x) => !only || only.includes(x.id) || only.includes(x.category))) {
    it(`${c.id}: ${c.turns[0]}`, async () => {
      const o = await run(c);
      outcomes.push(o);
      expect(o.failures, o.transcript.map((x) => x.reply).join("\n---\n")).toEqual([]);
    });
  }
});
