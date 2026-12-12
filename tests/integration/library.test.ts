import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, createUser } from "../helpers/db";
import type { Db } from "@/server/db/client";
import {
  libraryBooks,
  libraryPassages,
  messages,
  qualityFlags,
  sayings,
} from "@/server/db/schema";
import {
  loadConversationView,
  runTurn,
  startConversation,
} from "@/server/mentor/engine";
import {
  KeywordSafetyChecker,
  setSafetyCheckerForTests,
} from "@/server/mentor/safety-check";
import {
  setMentorModelForTests,
  type MentorModel,
  type ModelRequest,
} from "@/server/mentor/model";
import { MockMentorModel } from "@/server/mentor/mock-model";
import { searchPassages } from "@/server/library/search";
import { indexText } from "@/server/library/terms";
import { proposeSayingFromPassage } from "@/server/services/library";
import { setQueryExpanderForTests } from "@/server/library/query-expander";
import { setSayingStatus } from "@/server/services/reports";
import { exportAccount } from "@/server/services/account";
import type { StreamEvent } from "@/lib/mentor-view";

let t: Awaited<ReturnType<typeof createTestDb>>;
let db: Db;

const PATIENCE =
  "والصبر على البلاء مفتاح الفرج، فمن صبر على ما أصابه ورضي بقضاء ربه فتح الله له أبواب الرحمة، وجعل له من كل ضيق مخرجا، وأبدله بالحزن سرورا وبالخوف أمنا وبالعسر يسرا";
const PRAYER =
  "والصلاة في أول وقتها نور للقلب، ومن حافظ على الفرائض في أوقاتها وبكل شروطها وأركانها وآدابها عرف صدق العبد مع مولاه";

async function seedLibrary() {
  await db
    .insert(libraryBooks)
    .values({
      slug: "wasiyyati",
      title: "وصيتي لإخوتي وبناتي وأسرتي",
      pdfSha256: "x",
      pages: 10,
      pageOffset: null,
    });
  await db.insert(libraryPassages).values([
    {
      bookSlug: "wasiyyati",
      seq: 0,
      chapter: null,
      pdfPage: 2,
      printedPage: null,
      text: PATIENCE,
      searchText: indexText(PATIENCE),
    },
    {
      bookSlug: "wasiyyati",
      seq: 1,
      chapter: null,
      pdfPage: 3,
      printedPage: null,
      text: PRAYER,
      searchText: indexText(PRAYER),
    },
  ]);
}

beforeEach(async () => {
  t = await createTestDb();
  db = t.db;
  setMentorModelForTests(new MockMentorModel());
  setSafetyCheckerForTests(new KeywordSafetyChecker());
  await seedLibrary();
});
afterEach(async () => {
  setMentorModelForTests(undefined);
  setQueryExpanderForTests(undefined);
  await t.close();
});

type U = Awaited<ReturnType<typeof createUser>>;
async function turn(user: U, conversationId: string, text: string) {
  const events: StreamEvent[] = [];
  await runTurn({ user, conversationId, text, emit: (e) => events.push(e) });
  return events;
}
function spy(seen: ModelRequest[]): MentorModel {
  const inner = new MockMentorModel();
  return {
    id: "spy",
    async run(req) {
      seen.push(
        structuredClone({
          ...req,
          onText: undefined,
          onReset: undefined,
          signal: undefined,
        }) as unknown as ModelRequest,
      );
      return inner.run(req);
    },
  };
}
const lastUserTexts = (req: ModelRequest) => {
  const last = req.messages.at(-1)!;
  return Array.isArray(last.content)
    ? last.content.map((b) => (b.type === "text" ? b.text : ""))
    : [String(last.content)];
};

describe("library search", () => {
  it("finds passages by meaning-bearing words, whatever the prefixes", async () => {
    const hits = await searchPassages("كيف أصبر على البلاء الذي أصابني؟");
    expect(hits.map((h) => h.ref)).toEqual(["wasiyyati:0"]);
    expect(hits[0]).toMatchObject({
      bookTitle: "وصيتي لإخوتي وبناتي وأسرتي",
      page: "صفحة الملف 2",
    });
  });
  it("needs more than one shared word", async () => {
    expect(await searchPassages("البلاء والسفر والعمل")).toEqual([]);
  });
});

describe("library in a session", () => {
  it("gives the mentor relevant passages for the message, never the student", async () => {
    const seen: ModelRequest[] = [];
    setMentorModelForTests(spy(seen));
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    const events = await turn(user, conv, "أريد أن أتعلم الصبر على البلاء");

    const blocks = lastUserTexts(seen[0]!);
    const library = blocks.find((b) => b.startsWith("<library>"))!;
    expect(library).toContain('ref="wasiyyati:0"');
    expect(library).toContain('book="وصيتي لإخوتي وبناتي وأسرتي"');
    expect(library).toContain(PATIENCE);
    expect(blocks.at(-1)).toBe("أريد أن أتعلم الصبر على البلاء"); // the student's words come last

    // The student's screen, stream and export never carry the passage.
    expect(JSON.stringify(events)).not.toContain("مفتاح الفرج");
    const view = await loadConversationView(user.id, conv);
    expect(JSON.stringify(view)).not.toContain("مفتاح الفرج");
    expect(JSON.stringify(await exportAccount(user))).not.toContain(
      "مفتاح الفرج",
    );
    // Stored encrypted, like every message.
    const rows = await db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, conv));
    for (const r of rows) expect(r.apiEnc).not.toContain("مفتاح");

    const [p] = await db
      .select()
      .from(libraryPassages)
      .where(eq(libraryPassages.seq, 0));
    expect(p!.retrievals).toBe(1);
  });

  it("finds passages through the expander's keywords when the student's words differ from the book's", async () => {
    const seen: ModelRequest[] = [];
    setMentorModelForTests(spy(seen));
    const asked: string[] = [];
    setQueryExpanderForTests({
      async expand(text) {
        asked.push(text);
        return ["الصبر", "البلاء", "الفرج"];
      },
    });
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    await turn(user, conv, "الدنيا ضاقت بيا ومش لاقي مخرج");
    expect(asked).toEqual(["الدنيا ضاقت بيا ومش لاقي مخرج"]);
    expect(lastUserTexts(seen[0]!).find((b) => b.startsWith("<library>"))).toContain('ref="wasiyyati:0"');
  });

  it("goes on without passages if the expander fails", async () => {
    setQueryExpanderForTests({
      async expand() {
        throw new Error("timeout");
      },
    });
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    const events = await turn(user, conv, "أريد أن أتعلم الصبر على البلاء");
    expect(events.at(-1)).toMatchObject({ type: "done" });
  });

  it("does not send the same passage twice in a session", async () => {
    const seen: ModelRequest[] = [];
    setMentorModelForTests(spy(seen));
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    await turn(user, conv, "أريد أن أتعلم الصبر على البلاء");
    await turn(user, conv, "الصبر على البلاء صعب علي");
    expect(lastUserTexts(seen[1]!).some((b) => b.startsWith("<library>"))).toBe(
      false,
    );
  });

  it("sends no passages on a safety turn", async () => {
    const seen: ModelRequest[] = [];
    setMentorModelForTests(spy(seen));
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    await turn(user, conv, "أريد أن أنهي حياتي، لا أقدر على الصبر على البلاء");
    expect(lastUserTexts(seen[0]!).some((b) => b.startsWith("<library>"))).toBe(
      false,
    );
  });

  it("flags a mentor turn that copies a passage at length", async () => {
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    await turn(user, conv, "انقل لي ما قاله عن الصبر على البلاء");
    const flags = await db
      .select()
      .from(qualityFlags)
      .where(eq(qualityFlags.conversationId, conv));
    expect(flags.map((f) => f.kind)).toContain("library_verbatim");
  });

  it("does not flag a mentor turn that draws on a passage in its own words", async () => {
    const user = await createUser(db);
    const conv = await startConversation(user.id);
    const events = await turn(user, conv, "ماذا في كتبه عن الصبر على البلاء");
    expect(
      events
        .filter((e) => e.type === "text")
        .map((e) => (e as { delta: string }).delta)
        .join(""),
    ).toContain("في كتابه وصيتي");
    expect(
      await db
        .select()
        .from(qualityFlags)
        .where(eq(qualityFlags.conversationId, conv)),
    ).toEqual([]);
  });
});

describe("candidate sayings from the library", () => {
  it("turns words from a passage into a draft saying with its book and page; once approved, the mentor may quote it", async () => {
    const reviewer = await createUser(db, { role: "reviewer" });
    const [passage] = await db
      .select()
      .from(libraryPassages)
      .where(eq(libraryPassages.seq, 0));

    const bad = await proposeSayingFromPassage(reviewer.id, {
      passageId: passage!.id,
      text: "النجاح سلم لا مصعد والطموح بلا حدود",
    });
    expect(bad).toEqual({ ok: false, reason: "not_from_passage" });

    const res = await proposeSayingFromPassage(reviewer.id, {
      passageId: passage!.id,
      text: "الصبر على البلاء مفتاح الفرج",
    });
    expect(res.ok).toBe(true);
    const [s] = await db
      .select()
      .from(sayings)
      .where(eq(sayings.passageId, passage!.id));
    expect(s).toMatchObject({
      status: "draft",
      sourceBook: "وصيتي لإخوتي وبناتي وأسرتي",
      sourceDetail: "صفحة الملف 2",
    });

    // A draft is not quotable: the mentor's prompt lacks it and a quote of it is flagged.
    const seen: ModelRequest[] = [];
    setMentorModelForTests(spy(seen));
    const user = await createUser(db);
    let conv = await startConversation(user.id);
    await turn(user, conv, "مرحبا");
    expect(JSON.stringify(seen[0]!.system)).not.toContain(
      "الصبر على البلاء مفتاح الفرج",
    );

    await setSayingStatus(reviewer.id, s!.id, "approved");
    conv = await startConversation(user.id);
    await turn(user, conv, "مرحبا");
    const system = JSON.stringify(seen[1]!.system);
    expect(system).toContain(
      "«الصبر على البلاء مفتاح الفرج» — وصيتي لإخوتي وبناتي وأسرتي، صفحة الملف 2",
    );
  });
});
