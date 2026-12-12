import "server-only";
import { z } from "zod";

/**
 * All configuration is read and validated here, once, on first use.
 * Nothing else in the codebase reads process.env directly (except build-time
 * Next.js config), so a missing or malformed variable fails loudly in one place.
 */
const csv = z
  .string()
  .optional()
  .transform((v) =>
    (v ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    APP_URL: z.url().default("http://localhost:3000"),
    APP_NAME: z.string().min(1).default("إحياء"),

    DATABASE_URL: z.string().min(1),

    /** Comma-separated "keyId:base64Key" pairs; the first is used to encrypt, all are tried to decrypt. */
    DATA_ENCRYPTION_KEYS: z.string().min(1),

    MENTOR_PROVIDER: z.enum(["anthropic", "mock"]).default("anthropic"),
    ANTHROPIC_API_KEY: z.string().optional(),
    MENTOR_MODEL: z.string().default("claude-sonnet-5-5"),
    /** Small model for the per-message safety pre-check. */
    MENTOR_SAFETY_MODEL: z.string().default("claude-haiku-5-5"),
    MENTOR_EFFORT: z.enum(["low", "medium", "high", "xhigh", "max"]).default("medium"),
    MENTOR_MAX_TOOL_ROUNDS: z.coerce.number().int().min(1).max(12).default(6),
    MENTOR_DAILY_MESSAGE_LIMIT: z.coerce.number().int().min(1).default(60),
    /** Server-side refusal fallback (Anthropic beta). Disable only if the account cannot use it. */
    MENTOR_SERVER_FALLBACK: z
      .enum(["on", "off"])
      .default("on")
      .transform((v) => v === "on"),

    MAIL_TRANSPORT: z.enum(["smtp", "console"]).default("console"),
    SMTP_URL: z.string().optional(),
    MAIL_FROM: z.string().default("no-reply@localhost"),

    VAPID_PUBLIC_KEY: z.string().optional(),
    VAPID_PRIVATE_KEY: z.string().optional(),
    VAPID_SUBJECT: z.string().default("mailto:admin@localhost"),

    CRON_SECRET: z.string().min(16).optional(),

    /** Emails that get the reviewer role when they sign in. */
    REVIEWER_EMAILS: csv,
    ADMIN_EMAILS: csv,

    /** ISO country codes allowed to sign up, read from CDN geo headers when present. Empty = no restriction. */
    SIGNUP_COUNTRIES: csv,

    DONATION_URL: z.url().optional(),
    DONATION_DETAILS: z.string().optional(),

    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  })
  .superRefine((env, ctx) => {
    if (env.MENTOR_PROVIDER === "anthropic" && !env.ANTHROPIC_API_KEY) {
      ctx.addIssue({ code: "custom", path: ["ANTHROPIC_API_KEY"], message: "required when MENTOR_PROVIDER=anthropic" });
    }
    if (env.MAIL_TRANSPORT === "smtp" && !env.SMTP_URL) {
      ctx.addIssue({ code: "custom", path: ["SMTP_URL"], message: "required when MAIL_TRANSPORT=smtp" });
    }
    // A production build served on localhost (local e2e runs) may use the mock model and console mail;
    // anything reachable by others may not.
    const local = ["localhost", "127.0.0.1"].includes(new URL(env.APP_URL).hostname);
    if (env.NODE_ENV === "production" && !local) {
      if (env.MENTOR_PROVIDER === "mock") {
        ctx.addIssue({ code: "custom", path: ["MENTOR_PROVIDER"], message: "mock provider is not allowed in production" });
      }
      if (env.MAIL_TRANSPORT === "console") {
        ctx.addIssue({ code: "custom", path: ["MAIL_TRANSPORT"], message: "console mail is not allowed in production" });
      }
      if (!env.CRON_SECRET) {
        ctx.addIssue({ code: "custom", path: ["CRON_SECRET"], message: "required in production" });
      }
    }
  });

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

export function env(): Env {
  if (cached) return cached;
  // Treat empty strings (e.g. "DONATION_URL=" in an env file) as unset.
  const raw = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== undefined && v.trim() !== ""));
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  cached = parsed.data;
  return cached;
}

/** For tests only. */
export function resetEnvCache(): void {
  cached = undefined;
}

export function pushEnabled(): boolean {
  const e = env();
  return Boolean(e.VAPID_PUBLIC_KEY && e.VAPID_PRIVATE_KEY);
}
