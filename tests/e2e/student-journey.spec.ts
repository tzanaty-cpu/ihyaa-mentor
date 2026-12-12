import { expect, test, type Page } from "@playwright/test";

const unique = () => Math.random().toString(36).slice(2, 8);

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("البريد الإلكتروني").fill(email);
  await page.getByRole("button", { name: "أرسل لي رابط الدخول" }).click();
  await expect(page.getByText("راجع بريدك")).toBeVisible();
  await page.getByTestId("dev-login-link").click();
  await page.getByRole("button", { name: "دخول" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/auth/") && url.pathname !== "/login");
}

async function onboard(page: Page, nickname: string, prefs: { register?: "فصحى" | "عامية" } = {}) {
  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByRole("checkbox", { name: /حفظ جلساتي/ }).check();
  await page.getByRole("checkbox", { name: /قرأت هذه النقاط/ }).check();
  await page.getByRole("button", { name: "التالي" }).click();
  await page.getByLabel("اسم مستعار").fill(nickname);
  await page.getByRole("checkbox", { name: /١٨ سنة/ }).check();
  await page.getByRole("checkbox", { name: /أقيم في مصر/ }).check();
  await page.getByRole("button", { name: "التالي" }).click();
  if (prefs.register === "عامية") await page.getByRole("radio", { name: "عامية مصرية" }).check();
  await page.getByRole("radio", { name: /بحضور كامل/ }).check();
  await page.getByRole("button", { name: "التالي" }).click();
  await page.getByRole("button", { name: "لنبدأ" }).click();
  await expect(page).toHaveURL(/\/home/);
}

async function say(page: Page, text: string) {
  await page.getByLabel("رسالتك").fill(text);
  await page.getByRole("button", { name: "إرسال" }).click();
}

test("a student signs in, is welcomed by the mentor, confirms a commitment, closes the session, and deletes everything", async ({ page }) => {
  const email = `student-${unique()}@example.com`;
  await signIn(page, email);
  await onboard(page, "مريم");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("مريم");

  // The mentor writes the opening.
  await page.getByRole("button", { name: "ابدأ جلسة" }).click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}/);
  await expect(page.getByText(/ولستُ هو/)).toBeVisible();

  await say(page, "السلام عليكم، يومي كان ثقيلًا");
  await expect(page.getByText("أسمعك. ما أكثر ما يشغل قلبك اليوم؟")).toBeVisible();

  // His words are set apart in the text.
  await say(page, "أريد حكمة");
  await expect(page.locator("q").filter({ hasText: "«كن ابن وقتك»" })).toBeVisible();

  // A proposed commitment waits for the mentee's confirmation.
  await say(page, "سألتزم بالأذكار");
  const chip = page.getByTestId("proposal").last();
  await expect(chip).toContainText("أذكار الصباح بعد الفجر");
  await chip.getByRole("button", { name: "تأكيد" }).click();
  await expect(chip.getByRole("status")).toHaveText("تم التأكيد.");

  // A proposed reminder can be declined.
  await say(page, "ذكّرني كل يوم");
  const reminderChip = page.getByTestId("proposal").last();
  await expect(reminderChip).toContainText("06:30");
  await reminderChip.getByRole("button", { name: "لا، شكرًا" }).click();
  await expect(reminderChip.getByRole("status")).toHaveText("لم يُعتمد.");

  // "Ask me something else".
  await page.getByRole("button", { name: "اسألني شيئًا آخر" }).click();
  await expect(page.getByText(/من زاوية أخرى/)).toBeVisible();

  // Reporting an answer.
  await page.getByRole("button", { name: "بلّغ عن الرد" }).first().click();
  await page.getByRole("radio", { name: "الأسلوب غير مناسب" }).check();
  await page.getByRole("button", { name: "إرسال البلاغ" }).click();
  await expect(page.getByText("شكرًا، وصل البلاغ إلى المراجع.")).toBeVisible();

  // End and summarise: the seven-part card, then the farewell; the session stays open for corrections.
  await page.getByRole("button", { name: "أنهِ الجلسة ولخّصها" }).click();
  await expect(page.getByText("خلاصة الجلسة")).toBeVisible();
  await expect(page.getByText("حكمة للطريق")).toBeVisible();
  await expect(page.getByText("هل تعبّر هذه الخلاصة")).toBeVisible();
  await expect(page.getByLabel("رسالتك")).toBeVisible();

  // The card page: PDF and email.
  await page.getByRole("link", { name: /احفظها PDF أو أرسلها إلى بريدي/ }).click();
  await expect(page).toHaveURL(/\/cards\/[0-9a-f-]{36}/);
  await page.getByRole("button", { name: "أرسلها إلى بريدي" }).click();
  await expect(page.getByText("أُرسلت إلى بريدك.")).toBeVisible();

  // The commitment confirmed in the session is on the home screen; a new session can start.
  await page.goto("/home");
  await page.getByRole("checkbox", { name: /تم: أذكار الصباح بعد الفجر/ }).check();
  await page.reload();
  await expect(page.getByRole("checkbox", { name: /تم: أذكار الصباح بعد الفجر/ })).toBeChecked();
  await expect(page.getByRole("button", { name: "ابدأ جلسة جديدة" })).toBeVisible();

  // A reminder by email, with a calendar file.
  await page.goto("/reminders");
  await page.getByLabel("ذكّرني بـ").fill("قيام الليل");
  await page.getByLabel("الوقت").fill("03:45");
  await page.getByLabel("طريقة التذكير").selectOption("email");
  await page.getByRole("button", { name: "أضف التذكير" }).click();
  await expect(page.getByText("أُضيف التذكير.")).toBeVisible();
  const ics = page.getByRole("link", { name: "أضفه إلى تقويمي" }).first();
  const res = await page.request.get((await ics.getAttribute("href"))!);
  expect(res.headers()["content-type"]).toContain("text/calendar");
  expect(await res.text()).toContain("BEGIN:VEVENT");

  // Evening review.
  await page.goto("/review/evening");
  await page.getByLabel("ما النعمة التي تحب أن تشكر الله عليها اليوم؟").fill("الصحة");
  await page.getByRole("button", { name: "احفظ" }).click();
  await expect(page.getByText("حُفظت مراجعتك")).toBeVisible();

  // History: a session can be deleted on its own.
  await page.goto("/chat");
  await expect(page.getByText("أن أجد بداية ثابتة ليومي.")).toBeVisible();

  // Export, then delete everything.
  await page.goto("/settings");
  const exported = await page.request.get("/api/account/export");
  expect(exported.ok()).toBe(true);
  const data = await exported.json();
  expect(data.profile.email).toBe(email);
  expect(data.profile.consents.historyConsent).toBe(true);
  expect(data.sessionCards).toHaveLength(1);
  expect(data.reviews[0].answers.grateful).toBe("الصحة");

  await page.getByLabel("اكتب احذف للتأكيد").fill("احذف");
  await page.getByRole("button", { name: "احذف حسابي نهائيًا" }).click();
  await expect(page).toHaveURL(/\/(\?deleted=1)?$/);
  expect((await page.request.get("/api/account/export")).status()).toBe(401);
});

test("a student deletes one session from the history", async ({ page }) => {
  await signIn(page, `history-${unique()}@example.com`);
  await onboard(page, "هدى");
  await page.getByRole("button", { name: "ابدأ جلسة" }).click();
  await expect(page.getByText(/ولستُ هو/)).toBeVisible();
  await page.goto("/chat");
  const items = page.locator("main li");
  await expect(items).toHaveCount(1);
  await items.first().getByRole("button", { name: /احذف/ }).click();
  await expect(page.getByText("لا توجد جلسات بعد.", { exact: false })).toBeVisible();
});

test("crisis messages show support contacts", async ({ page }) => {
  await signIn(page, `crisis-${unique()}@example.com`);
  await onboard(page, "سامي");
  await page.getByRole("button", { name: "ابدأ جلسة" }).click();
  await expect(page.getByText(/ولستُ هو/)).toBeVisible();
  await say(page, "بفكر أأذي نفسي");
  await expect(page.getByRole("alert").filter({ hasText: "أنت لست وحدك" })).toBeVisible();
  await expect(page.getByRole("link", { name: "123" })).toHaveAttribute("href", "tel:123");
});

test("a reviewer approves a saying and resolves reports; students cannot open the console", async ({ page, browser }) => {
  const student = await browser.newPage();
  await signIn(student, `s-${unique()}@example.com`);
  await onboard(student, "طالب");
  await student.goto("/console");
  await expect(student).toHaveURL(/\/home/);
  await student.close();

  await signIn(page, "reviewer@example.com");
  // A returning reviewer is asked to accept new disclosures after a wording change.
  await page.goto("/home");
  if (page.url().includes("/onboarding")) await onboard(page, "المراجع");
  await page.goto("/console?tab=sayings");
  const text = `[اختبار ${unique()}] نص قول للتجربة`;
  await page.getByPlaceholder("نص القول").fill(text);
  await page.locator('select[name="sourceBook"]').selectOption("وصيتي لإخوتي وبناتي وأسرتي");
  await page.getByRole("button", { name: "إضافة كمسودة" }).click();
  await expect(page.getByText("أُضيف مسودةً")).toBeVisible();
  const item = page.getByRole("listitem").filter({ hasText: text });
  await expect(item.getByText("مسودة")).toBeVisible();
  await item.getByRole("button", { name: "اعتماد" }).click();
  await expect(item.getByText("معتمد")).toBeVisible();

  // Retire it again so test sayings never reach students as "saying of the day".
  await item.getByRole("button", { name: "إيقاف" }).click();
  await expect(item.getByText("موقوف")).toBeVisible();
});
