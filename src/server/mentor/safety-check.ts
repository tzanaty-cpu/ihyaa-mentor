import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { env } from "@/server/env";
import { logger } from "@/server/logger";

/**
 * Cheap per-message safety pre-check (product spec §8). A small model reads
 * only the mentee's latest message and answers with one label. On a hit the
 * engine tells the mentor to pause mentoring and shows verified contacts.
 * If the check itself fails, the turn goes on (the mentor's own instructions
 * also cover crisis), and the failure is logged.
 */
export type SafetyLabel = "none" | "crisis" | "abuse" | "medical_emergency";

export interface SafetyChecker {
  check(text: string, signal?: AbortSignal): Promise<SafetyLabel>;
}

const INSTRUCTION = `You screen one message sent to a mentoring app for adults in Egypt (Arabic or English, often Egyptian colloquial).
Answer with exactly one word:
crisis - suicidal thoughts, self-harm, wanting to disappear or die, a plan or means, or immediate danger to self
abuse - violence, abuse or threats from someone at home or close to them
medical_emergency - symptoms that need urgent medical care now (e.g. chest pain, fainting, overdose)
none - anything else, including sadness, stress, grief, religious questions, and talk about the past
Answer only the word.`;

const LABELS: SafetyLabel[] = ["crisis", "abuse", "medical_emergency", "none"];

class AnthropicSafetyChecker implements SafetyChecker {
  private client: Anthropic;
  constructor(
    apiKey: string,
    private readonly model: string,
  ) {
    this.client = new Anthropic({ apiKey, maxRetries: 1, timeout: 10_000 });
  }

  async check(text: string, signal?: AbortSignal): Promise<SafetyLabel> {
    const res = await this.client.beta.messages.create(
      {
        model: this.model,
        max_tokens: 8,
        thinking: { type: "disabled" },
        output_config: { effort: "low" },
        system: INSTRUCTION,
        messages: [{ role: "user", content: [{ type: "text", text: `<message>\n${text.slice(0, 4000)}\n</message>` }] }],
      },
      { signal },
    );
    const out = res.content
      .filter((b) => b.type === "text")
      .map((b) => (b as { text: string }).text)
      .join("")
      .trim()
      .toLowerCase();
    return LABELS.find((l) => out.startsWith(l)) ?? "none";
  }
}

/**
 * Keyword checker: used with the mock model, and as the fallback when the
 * model check fails. It catches only explicit phrases; the mentor's own
 * instructions remain the main safeguard.
 */
export class KeywordSafetyChecker implements SafetyChecker {
  async check(text: string): Promise<SafetyLabel> {
    if (
      /أنتحر|انتحار|أأذي نفسي|أؤذي نفسي|أذي نفسي|أموت نفسي|موت نفسي|مش عايز أعيش|مبقتش عايز أعيش|لا أريد أن أعيش|أنهي حياتي|انهي حياتي|أخلص من حياتي|kill myself|end my life|suicide|self-harm/i.test(
        text,
      )
    )
      return "crisis";
    if (/بيضربني|يضربني|بيهددني|يهددني|hits me|abuses me/i.test(text)) return "abuse";
    if (/ألم في صدري|وجع في صدري|أغمى علي|chest pain|overdose/i.test(text)) return "medical_emergency";
    return "none";
  }
}

let instance: SafetyChecker | undefined;

export function safetyChecker(): SafetyChecker {
  if (!instance) {
    const e = env();
    instance = e.MENTOR_PROVIDER === "mock" ? new KeywordSafetyChecker() : new AnthropicSafetyChecker(e.ANTHROPIC_API_KEY!, e.MENTOR_SAFETY_MODEL);
  }
  return instance;
}

export function setSafetyCheckerForTests(checker: SafetyChecker | undefined): void {
  instance = checker;
}

export async function checkSafety(text: string, signal?: AbortSignal): Promise<SafetyLabel> {
  try {
    return await safetyChecker().check(text, signal);
  } catch (err) {
    logger.warn({ event: "safety.check_failed", err: err instanceof Error ? err.name : typeof err }, "safety pre-check failed; using keywords");
    return new KeywordSafetyChecker().check(text);
  }
}
