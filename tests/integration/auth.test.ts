import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "../helpers/db";
import { requestLoginLink, verifyLoginToken } from "@/server/auth/login";
import { userForSessionToken } from "@/server/auth/session";
import { consoleOutbox } from "@/server/mail";
import { loginTokens, users } from "@/server/db/schema";

let t: Awaited<ReturnType<typeof createTestDb>>;
beforeEach(async () => {
  t = await createTestDb();
  consoleOutbox.length = 0;
});
afterEach(() => t.close());

const ctx = { ipHash: "ip-test" };
const tokenFromMail = () => {
  const m = consoleOutbox.at(-1)!.text.match(/token=([^\s]+)/);
  return decodeURIComponent(m![1]!);
};

describe("magic-link sign-in", () => {
  it("sends a link, stores only the token's hash, and signs in once", async () => {
    expect(await requestLoginLink("  Mariam@Example.com ", ctx)).toEqual({ ok: true });
    const token = tokenFromMail();
    const [row] = await t.db.select().from(loginTokens);
    expect(row!.email).toBe("mariam@example.com");
    expect(row!.tokenHash).not.toContain(token);

    const first = await verifyLoginToken(token);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.isNew).toBe(true);
    expect((await userForSessionToken(first.sessionToken))?.email).toBe("mariam@example.com");

    expect(await verifyLoginToken(token)).toEqual({ ok: false });
  });

  it("rejects expired and unknown tokens", async () => {
    await requestLoginLink("a@example.com", ctx);
    const token = tokenFromMail();
    await t.db.update(loginTokens).set({ expiresAt: new Date(Date.now() - 1000) });
    expect(await verifyLoginToken(token)).toEqual({ ok: false });
    expect(await verifyLoginToken("nonsense")).toEqual({ ok: false });
    expect(await verifyLoginToken("")).toEqual({ ok: false });
  });

  it("rate-limits requests per email", async () => {
    for (let i = 0; i < 5; i++) expect((await requestLoginLink("b@example.com", { ipHash: `ip${i}` })).ok).toBe(true);
    expect(await requestLoginLink("b@example.com", { ipHash: "ip-x" })).toEqual({ ok: false, reason: "rate_limited" });
  });

  it("rejects invalid email addresses", async () => {
    expect(await requestLoginLink("not-an-email", ctx)).toEqual({ ok: false, reason: "invalid_email" });
    expect(consoleOutbox).toHaveLength(0);
  });

  it("gives configured reviewers the reviewer role", async () => {
    await requestLoginLink("reviewer@example.com", ctx);
    const r = await verifyLoginToken(tokenFromMail());
    expect(r.ok && r.user.role).toBe("reviewer");
    const [u] = await t.db.select().from(users).where(eq(users.email, "reviewer@example.com"));
    expect(u!.role).toBe("reviewer");
  });
});
