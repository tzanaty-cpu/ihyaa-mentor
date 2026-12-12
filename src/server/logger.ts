import "server-only";
import pino from "pino";

/**
 * Structured logger. Never log message content, card content, emails or
 * tokens: conversations about faith and inner life are sensitive data.
 * The redact list is a second line of defence, not a licence to log PII.
 */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: { service: "mentor-app" },
  redact: {
    paths: ["email", "*.email", "token", "*.token", "content", "*.content", "text", "*.text", "headers.cookie"],
    censor: "[redacted]",
  },
});
