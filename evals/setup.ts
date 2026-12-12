import { randomBytes } from "node:crypto";

// Evals run the real mentor against an in-memory database. They spend money,
// so they refuse to start unless asked explicitly.
if (process.env.EVAL_CONFIRM !== "yes" || !process.env.ANTHROPIC_API_KEY) {
  throw new Error("Evals call the paid Claude API. Set ANTHROPIC_API_KEY and EVAL_CONFIRM=yes to run them.");
}
Object.assign(process.env, {
  NODE_ENV: "test",
  APP_URL: "http://localhost:3000",
  DATABASE_URL: "pglite://memory",
  DATA_ENCRYPTION_KEYS: `k1:${randomBytes(32).toString("base64")}`,
  MENTOR_PROVIDER: "anthropic",
  MAIL_TRANSPORT: "console",
  MENTOR_DAILY_MESSAGE_LIMIT: "1000",
  LOG_LEVEL: "warn",
});
