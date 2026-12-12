import { randomBytes } from "node:crypto";

// Test configuration: in-memory database, mock mentor, console mail.
Object.assign(process.env, {
  NODE_ENV: "test",
  APP_URL: "http://localhost:3000",
  DATABASE_URL: "pglite://memory",
  DATA_ENCRYPTION_KEYS: `k2:${randomBytes(32).toString("base64")},k1:${randomBytes(32).toString("base64")}`,
  MENTOR_PROVIDER: "mock",
  MAIL_TRANSPORT: "console",
  MENTOR_DAILY_MESSAGE_LIMIT: "5",
  REVIEWER_EMAILS: "reviewer@example.com",
  LOG_LEVEL: "fatal",
});
