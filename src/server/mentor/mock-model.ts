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
      const findResult = toolResults.find((r) => r.type === "tool_result" && this.toolNameFor(req.messages, r.tool_use_id) === "find_saying");
      if (findResult && findResult.type === "tool_result") {
        const id = this.firstSayingId(findResult.content);
        if (id) return this.toolCall(req, "cite_saying", { saying_id: id }, "في كلام للدكتور حسن قريب من حالك.");
      }
      return this.text(req, "ربنا يبارك لك. خد وقتك، وأنا معاك.");
    }

    const userText = lastUserText(req.messages);
    if (/انتحار|أذي نفسي|اذي نفسي|أموت/.test(userText)) {
      return this.toolCall(req, "refer_to_support", { kind: "crisis" }, "أنا سامعك، وسلامتك أهم حاجة دلوقتي.");
    }
    if (/فتوى|حلال|حرام/.test(userText)) {
      return this.toolCall(req, "refer_to_support", { kind: "fiqh" }, "السؤال ده مكانه أهل العلم.");
    }
    if (/آية|اية|قرآن/.test(userText)) {
      return this.toolCall(req, "quote_quran", { surah: 94, from_ayah: 5, to_ayah: 6 }, "افتكر معايا الآيتين دول.");
    }
    if (/قول|حكمة/.test(userText)) {
      return this.toolCall(req, "find_saying", { query: userText.slice(0, 100) }, "");
    }
    if (/نختم|ختام|مع السلامة/.test(userText)) {
      return this.toolCall(
        req,
        "close_session",
        {
          came_with: "جيت وانت حاسس بثقل في يومك.",
          became_clear: "إن الخطوة الصغيرة الثابتة أنفع من الحماس الكبير.",
          decisions: ["أبدأ يومي بأذكار الصباح"],
          next_steps: [{ text: "أذكار الصباح", when: "كل يوم بعد الفجر" }],
          saying_id: null,
          bring_next_time: "إيه اللي ساعدك تلتزم، وإيه اللي عطّلك.",
        },
        "نختم جلستنا بخير.",
      );
    }
    return this.text(req, "سمعتك. إيه أكتر حاجة شاغلة قلبك النهارده؟");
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

  private firstSayingId(content: unknown): string | undefined {
    const text = typeof content === "string" ? content : Array.isArray(content) ? content.map((c) => (c as { text?: string }).text ?? "").join("") : "";
    try {
      const parsed = JSON.parse(text) as { results?: { id: string }[] };
      return parsed.results?.[0]?.id;
    } catch {
      return undefined;
    }
  }
}

function lastUserText(messages: BetaMessageParam[]): string {
  const last = [...messages].reverse().find((m) => m.role === "user");
  if (!last) return "";
  if (typeof last.content === "string") return last.content;
  return last.content
    .map((b) => (b.type === "text" ? b.text : ""))
    .filter((t) => !t.startsWith("<context>"))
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
