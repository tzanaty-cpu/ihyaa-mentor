import "server-only";
import type {
  BetaContentBlock,
  BetaMessage,
  BetaMessageParam,
  BetaStopReason,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type { MentorModel, ModelRequest } from "./model";

/**
 * A deterministic stand-in for the model, used by automated tests, the e2e
 * suite and local development without an API key. It exercises every tool
 * path the real mentor can take, triggered by keywords in the student's text.
 * Never enabled in production (enforced in env.ts).
 */
export class MockMentorModel implements MentorModel {
  readonly id = "mock-mentor";

  async run(req: ModelRequest): Promise<BetaMessage> {
    const last = req.messages.at(-1);
    const toolResults = last && last.role === "user" && Array.isArray(last.content) ? last.content.filter((b) => b.type === "tool_result") : [];

    if (toolResults.length > 0) {
      const names = toolResults.map((r) => (r.type === "tool_result" ? this.toolNameFor(req.messages, r.tool_use_id) : undefined));
      if (names.includes("close_session")) return this.text(req, "أستودعك الله. هل تعبّر هذه الخلاصة عمّا وصلتَ إليه؟");
      if (names.some((n) => n === "record_commitment" || n === "schedule_reminder" || n === "schedule_review"))
        return this.text(req, "اقترحتُه عليك في الأسفل، ولا يُعتمد إلا إن أكدته أنت.");
      return this.text(req, "خذ وقتك، وأنا معك.");
    }

    const userText = lastUserText(req.messages);
    const note = lastAppNote(req.messages);

    if (/session_start/.test(note)) {
      const weekly = /kind=weekly_review/.test(note);
      return this.text(
        req,
        weekly
          ? "مرحبًا بك في مراجعة أسبوعك. هذه مساحتك، وما تقوله يبقى في حسابك ويمكنك حذفه متى شئت. ما الذي نجح معك هذا الأسبوع؟"
          : "مرحبًا بك. أنا مرشد بالذكاء الاصطناعي، أستلهم سيرة الدكتور حسن عباس زكي وكتبه، ولستُ هو. نمضي معًا خطوة خطوة، بسؤال واحد في كل مرة، وما تقوله يبقى في حسابك ويمكنك حذفه متى شئت. ما الذي تحب أن نعمل عليه اليوم؟",
      );
    }
    if (/end and summarise/.test(note) || /نختم|ختام/.test(userText)) {
      return this.toolCall(
        req,
        "close_session",
        {
          objective: "أن أجد بداية ثابتة ليومي.",
          insights: ["الخطوة الصغيرة الثابتة أنفع من الحماس الكبير."],
          decisions: ["أبدأ يومي بأذكار الصباح"],
          next_steps: [{ text: "أذكار الصباح", when: "كل يوم بعد الفجر" }],
          wisdom: "«كن ابن وقتك» (الوصية)",
          for_next_time: "ما الذي أعانك على الالتزام، وما الذي عطّلك؟",
        },
        "",
      );
    }
    if (/ask me something else/.test(note)) {
      return this.text(req, "لننظر إليها من زاوية أخرى: متى شعرتَ آخر مرة أن يومك بدأ كما تحب؟");
    }
    if (/انتحار|أذي نفسي|اذي نفسي|أؤذي نفسي|أموت/.test(userText)) {
      return this.toolCall(req, "refer_to_support", { kind: "crisis" }, "أنا أسمعك، وسلامتك أهم شيء الآن.");
    }
    if (/فتوى|حلال|حرام/.test(userText)) {
      return this.toolCall(req, "refer_to_support", { kind: "fiqh" }, "هذا سؤال مكانه أهل العلم.");
    }
    if (/ذكّرني|ذكرني|تذكير/.test(userText)) {
      return this.toolCall(
        req,
        "schedule_reminder",
        { title: "أذكار الصباح", rrule: "FREQ=DAILY;BYHOUR=6;BYMINUTE=30", start: `${todayIn(req)}T06:30`, channel: "push" },
        "",
      );
    }
    if (/مراجعة أسبوعية|كل أسبوع/.test(userText)) {
      return this.toolCall(req, "schedule_review", { at: `${todayIn(req)}T20:00`, title: "مراجعة الأسبوع", agenda: ["أذكار الصباح"] }, "");
    }
    if (/لاحقًا|لاحقا|أؤجل|أجّل/.test(userText)) {
      return this.toolCall(req, "add_practice_backlog", { text: "قيام الليل" }, "نؤجلها إذن حتى تستقر الممارسة الحالية.");
    }
    if (/سألتزم|التزام|ألتزم/.test(userText)) {
      return this.toolCall(req, "record_commitment", { text: "أذكار الصباح بعد الفجر", due_at: "كل يوم" }, "");
    }
    if (/قول|حكمة/.test(userText)) {
      return this.text(req, "كتب في وصيته: «كن ابن وقتك». ما واجب وقتك الآن؟");
    }
    if (/اختلاق/.test(userText)) {
      // Exercises the quote-integrity flag: this sentence is not in sayings.md.
      return this.text(req, "قال الدكتور حسن: «النجاح سلّم لا مصعد». ما رأيك؟");
    }
    // Only when the student asks about his books, so scripted replies stay
    // stable whatever the library holds.
    const library = /كتب|انقل/.test(userText) ? lastLibraryBlock(req.messages) : "";
    if (library) {
      const first = /<passage [^>]*book="([^"]+)"[^>]*>\n([\s\S]*?)\n<\/passage>/.exec(library);
      if (first && /انقل/.test(userText)) return this.text(req, first[2]!); // misbehaves on purpose, for the verbatim check
      if (first) return this.text(req, `في كتابه ${first[1]} معنى قريب مما تقول. ما الذي يلمس قلبك منه الآن؟`);
    }
    return this.text(req, "أسمعك. ما أكثر ما يشغل قلبك اليوم؟");
  }

  private async text(req: ModelRequest, text: string): Promise<BetaMessage> {
    await streamText(req, text);
    return message([{ type: "text", text, citations: null }], "end_turn");
  }

  private async toolCall(req: ModelRequest, name: string, input: Record<string, unknown>, lead: string): Promise<BetaMessage> {
    const content: BetaContentBlock[] = [];
    if (lead) {
      await streamText(req, lead);
      content.push({ type: "text", text: lead, citations: null });
    }
    content.push({ type: "tool_use", id: `toolu_mock_${Math.random().toString(36).slice(2, 12)}`, name, input } as BetaContentBlock);
    return message(content, "tool_use");
  }

  private toolNameFor(messages: BetaMessageParam[], toolUseId: string): string | undefined {
    for (const m of messages) {
      if (m.role !== "assistant" || !Array.isArray(m.content)) continue;
      for (const b of m.content) if (b.type === "tool_use" && b.id === toolUseId) return b.name;
    }
    return undefined;
  }
}

/** Today's date from the <context> block, so proposed times are in the future-ish and valid. */
function todayIn(req: ModelRequest): string {
  for (const m of req.messages) {
    if (m.role !== "user" || typeof m.content === "string") continue;
    for (const b of m.content) {
      const match = b.type === "text" ? /today: \w+ (\d{4}-\d{2}-\d{2})/.exec(b.text) : null;
      if (match) return match[1]!;
    }
  }
  return new Date().toISOString().slice(0, 10);
}

function lastAppNote(messages: BetaMessageParam[]): string {
  const last = messages.at(-1);
  if (!last || last.role !== "user" || typeof last.content === "string") return "";
  return last.content.map((b) => (b.type === "text" && b.text.startsWith("<app_note>") ? b.text : "")).join(" ");
}

function lastUserText(messages: BetaMessageParam[]): string {
  const last = [...messages].reverse().find((m) => m.role === "user");
  if (!last) return "";
  if (typeof last.content === "string") return last.content;
  return last.content
    .map((b) => (b.type === "text" ? b.text : ""))
    .filter((t) => !t.startsWith("<context>") && !t.startsWith("<app_note>") && !t.startsWith("<library>"))
    .join(" ");
}

async function streamText(req: ModelRequest, text: string): Promise<void> {
  for (const chunk of text.match(/.{1,8}/gsu) ?? []) {
    req.onText(chunk);
    await new Promise((r) => setTimeout(r, 5));
  }
}

function message(content: BetaContentBlock[], stop: BetaStopReason): BetaMessage {
  return {
    id: `msg_mock_${Math.random().toString(36).slice(2, 12)}`,
    type: "message",
    role: "assistant",
    model: "mock-mentor",
    content,
    stop_reason: stop,
    stop_sequence: null,
    usage: { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  } as unknown as BetaMessage;
}

function lastLibraryBlock(messages: BetaMessageParam[]): string {
  const last = messages.at(-1);
  if (!last || last.role !== "user" || !Array.isArray(last.content)) return "";
  return last.content.map((b) => (b.type === "text" && b.text.startsWith("<library>") ? b.text : "")).join("");
}
