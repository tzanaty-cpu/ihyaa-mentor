import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type {
  BetaMessage,
  BetaMessageParam,
  BetaTextBlockParam,
  BetaTool,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { env } from "@/server/env";
import { MockMentorModel } from "./mock-model";

export type ModelRequest = {
  system: BetaTextBlockParam[];
  tools: BetaTool[];
  messages: BetaMessageParam[];
  signal?: AbortSignal;
  /** Text as it is generated. */
  onText: (delta: string) => void;
  /** Called before a retry: text already streamed for this request should be discarded. */
  onReset: () => void;
};

export interface MentorModel {
  readonly id: string;
  run(req: ModelRequest): Promise<BetaMessage>;
}

/** The SDK rejects with a JSON parse error when a streamed tool input is unusable; that case is retried. */
class AnthropicMentorModel implements MentorModel {
  readonly id: string;
  private client: Anthropic;

  constructor(
    private readonly opts: { apiKey: string; model: string; effort: "low" | "medium" | "high" | "xhigh" | "max"; serverFallback: boolean },
  ) {
    this.id = opts.model;
    this.client = new Anthropic({ apiKey: opts.apiKey, maxRetries: 2, timeout: 120_000 });
  }

  async run(req: ModelRequest): Promise<BetaMessage> {
    for (let attempt = 0; ; attempt++) {
      const stream = this.client.beta.messages.stream(
        {
          model: this.opts.model,
          max_tokens: 16_000,
          system: req.system,
          tools: req.tools,
          messages: req.messages,
          cache_control: { type: "ephemeral" },
          output_config: { effort: this.opts.effort },
          ...(this.opts.serverFallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
        },
        { signal: req.signal },
      );
      stream.on("text", (delta) => req.onText(delta));
      try {
        return await stream.finalMessage();
      } catch (err) {
        // API errors (auth, rate limit, overload) are surfaced; the SDK already retried them.
        if (err instanceof Anthropic.APIError || req.signal?.aborted || attempt >= 2) throw err;
        req.onReset();
      }
    }
  }
}

let instance: MentorModel | undefined;

export function mentorModel(): MentorModel {
  if (!instance) {
    const e = env();
    instance =
      e.MENTOR_PROVIDER === "mock"
        ? new MockMentorModel()
        : new AnthropicMentorModel({
            apiKey: e.ANTHROPIC_API_KEY!,
            model: e.MENTOR_MODEL,
            effort: e.MENTOR_EFFORT,
            serverFallback: e.MENTOR_SERVER_FALLBACK,
          });
  }
  return instance;
}

export function setMentorModelForTests(model: MentorModel | undefined): void {
  instance = model;
}
