import { expect, test } from "@playwright/test";

test.describe("HTTP security", () => {
  test("pages carry a nonce-based CSP and hardening headers", async ({ request }) => {
    const res = await request.get("/login");
    const h = res.headers();
    expect(h["content-security-policy"]).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["x-powered-by"]).toBeUndefined();
  });

  test("signed-out visitors are sent to the login page", async ({ request }) => {
    const res = await request.get("/home", { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    expect(res.headers()["location"]).toContain("/login");
  });

  test("the chat API requires a session", async ({ request, baseURL }) => {
    const res = await request.post("/api/chat/00000000-0000-0000-0000-000000000000", {
      data: { text: "hi" },
      headers: { origin: baseURL! },
    });
    expect(res.status()).toBe(401);
  });

  test("cross-origin API writes are rejected", async ({ request }) => {
    const res = await request.post("/api/push/subscribe", { data: {}, headers: { origin: "https://evil.example" } });
    expect(res.status()).toBe(403);
  });

  test("the cron endpoint requires its secret", async ({ request }) => {
    expect((await request.get("/api/cron/reminders")).status()).toBe(401);
    expect((await request.get("/api/cron/reminders", { headers: { authorization: "Bearer wrong" } })).status()).toBe(401);
  });

  test("a used or unknown sign-in token is rejected", async ({ page }) => {
    await page.goto("/auth/verify?token=not-a-real-token");
    await page.getByRole("button", { name: "دخول" }).click();
    await expect(page.getByRole("heading", { name: "الرابط غير صالح" })).toBeVisible();
  });
});
