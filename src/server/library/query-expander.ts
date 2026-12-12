import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { env } from "@/server/env";
import { logger } from "@/server/logger";

/**
 * Students write in everyday (often Egyptian) Arabic; Dr. Hassan's books use
 * classical Sufi and religious vocabulary. Before searching the library, a
 * small model turns the student's message into a few search words in the
 * books' language ("مش عارف أركز في الصلاة" → "الخشوع، حضور القلب، الصلاة").
 * It sees only the latest message and the mentor's previous turn, returns
 * words only, and the search falls back to the plain message if it fails.
 */
export interface QueryExpander {
  expand(text: string, previous: string, signal?: AbortSignal): Promise<string[]>;
}

const INSTRUCTION = `You help search the books of an Egyptian Sufi scholar (classical Arabic: tasawwuf, adab, dhikr, prayer, repentance, patience, tawakkul, the self and its training).
Given a student's message (and the mentor's previous turn for context), write up to 8 search words or two-word phrases in Modern Standard Arabic, using the vocabulary such books use, for the topic the student is asking about.
Answer only the words, separated by Arabic commas (،). No explanation. If the message has no topic (a greeting, yes/no), answer nothing.`;

/** Words from the model's answer: at most 8, short, letters and spaces only. */
export function parseKeywords(out: string): string[] {
  return out
    .split(/[،,\n]/)
    .map((s) => s.replace(/[^\p{L}\s]/gu, " ").replace(/\s+/g, " ").trim())
    .filter((s) => s.length >= 2 && s.split(" ").length <= 3)
    .slice(0, 8);
}

class AnthropicQueryExpander implements QueryExpander {
  private client: Anthropic;
  constructor(
    apiKey: string,
    private readonly model: string,
  ) {
    this.client = new Anthropic({ apiKey, maxRetries: 0, timeout: 6_000 });
  }

  async expand(text: string, previous: string, signal?: AbortSignal): Promise<string[]> {
    const res = await this.client.beta.messages.create(
      {
        model: this.model,
        max_tokens: 80,
        thinking: { type: "disabled" },
        output_config: { effort: "low" },
        system: INSTRUCTION,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: `<previous_mentor_turn>\n${previous.slice(0, 1500)}\n</previous_mentor_turn>\n<message>\n${text.slice(0, 3000)}\n</message>`,
              },
            ],
          },
        ],
      },
      { signal },
    );
    if (res.stop_reason === "refusal") return [];
    return parseKeywords(
      res.content
        .filter((b) => b.type === "text")
        .map((b) => (b as { text: string }).text)
        .join(""),
    );
  }
}

/** With the mock mentor (tests, local development) the search uses the student's words alone. */
class NoExpansion implements QueryExpander {
  async expand(): Promise<string[]> {
    return [];
  }
}

let instance: QueryExpander | undefined;

export function queryExpander(): QueryExpander {
  if (!instance) {
    const e = env();
    instance = e.MENTOR_PROVIDER === "mock" ? new NoExpansion() : new AnthropicQueryExpander(e.ANTHROPIC_API_KEY!, e.MENTOR_SAFETY_MODEL);
  }
  return instance;
}

export function setQueryExpanderForTests(expander: QueryExpander | undefined): void {
  instance = expander;
}

export async function expandQuery(text: string, previous: string, signal?: AbortSignal): Promise<string[]> {
  try {
    return await queryExpander().expand(text, previous, signal);
  } catch (err) {
    logger.warn({ event: "library.expand_failed", err: err instanceof Error ? err.name : typeof err }, "query expansion failed; searching the message alone");
    return [];
  }
}
