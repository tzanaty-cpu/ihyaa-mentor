import { afterEach, describe, expect, it } from "vitest";
import { env, resetEnvCache } from "@/server/env";

const snapshot = { ...process.env };
afterEach(() => {
  process.env = { ...snapshot };
  resetEnvCache();
});

function withEnv(over: Record<string, string>) {
  process.env = { ...snapshot, ...over };
  resetEnvCache();
  return () => env();
}

describe("environment validation", () => {
  it("treats empty values as unset", () => {
    expect(withEnv({ DONATION_URL: "" })().DONATION_URL).toBeUndefined();
  });

  it("refuses the mock model and console mail in a public production deployment", () => {
    const load = withEnv({ NODE_ENV: "production", APP_URL: "https://mentor.example.org", MENTOR_PROVIDER: "mock", MAIL_TRANSPORT: "console", CRON_SECRET: "" });
    expect(load).toThrow(/MENTOR_PROVIDER[\s\S]*MAIL_TRANSPORT[\s\S]*CRON_SECRET/);
  });

  it("allows them for a production build served on localhost (local e2e)", () => {
    expect(() => withEnv({ NODE_ENV: "production", APP_URL: "http://localhost:3100", MENTOR_PROVIDER: "mock" })()).not.toThrow();
  });

  it("requires an API key for the real model", () => {
    expect(withEnv({ MENTOR_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "" })).toThrow(/ANTHROPIC_API_KEY/);
  });

  it("parses reviewer emails as a list", () => {
    expect(withEnv({ REVIEWER_EMAILS: "a@x.org, b@x.org" })().REVIEWER_EMAILS).toEqual(["a@x.org", "b@x.org"]);
  });
});
