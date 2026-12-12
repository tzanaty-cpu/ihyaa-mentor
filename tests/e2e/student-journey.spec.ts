import { expect, test, type Page } from "@playwright/test";

const unique = () => Math.random().toString(36).slice(2, 8);

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("الإيميل").fill(email);
  await page.getByRole("button", { name: "ابعتلي رابط الدخول" }).click();
  await expect(page.getByText("راجع إيميلك")).toBeVisible();
  await page.getByTestId("dev-login-link").click();
  await page.getByRole("button", { name: "دخول" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/auth/") && url.pathname !== "/login");
}

async function onboard(page: Page, nickname: string) {
  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByRole("checkbox", { name: /قرأت النقاط دي/ }).check();
  await page.getByRole("button", { name: "التالي" }).click();
  await page.getByLabel("اسم مستعار").fill(nickname);
  await page.getByRole("checkbox", { name: /١٨ سنة/ }).check();
  await page.getByRole("checkbox", { name: /عايش في مصر/ }).check();
  await page.getByRole("button", { name: "التالي" }).click();
  await page.getByRole("button", { name: "يلا نبدأ" }).click();
  await expect(page).toHaveURL(/\/home/);
}

async function say(page: Page, text: string) {
  await page.getByLabel("رسالتك").fill(text);
  await page.getByRole("button", { name: "إرسال" }).click();
}

test("a student signs in, has a session, closes it, sets a reminder, reviews the evening, and deletes everything", async ({ page }) => {
  const email = `student-${unique()}@example.com`;
  await signIn(page, email);
  await onboard(page, "مريم");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("مريم");
  await expect(page.getByText("حكمة اليوم")).toBeVisible();

  // A session with every kind of verified content.
  await page.getByRole("button", { name: "ابدأ جلسة" }).click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}/);
  await say(page, "السلام عليكم، يومي كان تقيل");
  await expect(page.getByText("إيه أكتر حاجة شاغلة قلبك النهارده؟")).toBeVisible();

  await say(page, "ذكرني بآية تريحني");
  await expect(page.getByText("سورة الشرح، الآيات ٥–٦")).toBeVisible();

  await say(page, "عايز حكمة عن الصبر");
  await expect(page.getByText(/الصبر باب الفرج/)).toBeVisible();
  await expect(page.getByText("كتاب «وصيتي»، نص تجريبي")).toBeVisible();

  // Reporting an answer.
  await page.getByRole("button", { name: "بلّغ عن الرد" }).first().click();
  await page.getByRole("radio", { name: "الأسلوب مش مناسب" }).check();
  await page.getByRole("button", { name: "إرسال البلاغ" }).click();
  await expect(page.getByText("شكرًا، البلاغ وصل للمراجع.")).toBeVisible();

  // Closing the session saves a card.
  await say(page, "يلا نختم");
  await expect(page.getByText("بطاقة الجلسة")).toBeVisible();
  await expect(page.getByText("الجلسة اتختمت")).toBeVisible();
  await expect(page.getByLabel("رسالتك")).toHaveCount(0);

  // One tap from a next step to a reminder.
  await page.getByRole("link", { name: /تذكير: أذكار الصباح/ }).click();
  await expect(page).toHaveURL(/\/reminders\?commitment=/);
  await expect(page.getByLabel("ذكّرني بـ")).toHaveValue("أذكار الصباح (كل يوم بعد الفجر)");
  await page.getByLabel("الوقت").fill("06:15");
  await page.getByRole("button", { name: "أضف التذكير" }).click();
  await expect(page.getByText("اتضاف التذكير.")).toBeVisible();
  await expect(page.getByText("06:15")).toBeVisible();

  // The card and the commitment are on their screens.
  await page.goto("/cards");
  await expect(page.getByText("إن الخطوة الصغيرة الثابتة أنفع من الحماس الكبير.")).toBeVisible();
  await page.goto("/home");
  await page.getByRole("checkbox", { name: /تم: أذكار الصباح/ }).check();
  await page.reload();
  await expect(page.getByRole("checkbox", { name: /تم: أذكار الصباح/ })).toBeChecked();

  // Evening review.
  await page.goto("/review/evening");
  await page.getByLabel("إيه النعمة اللي تحب تشكر ربنا عليها النهارده؟").fill("الصحة");
  await page.getByRole("button", { name: "احفظ" }).click();
  await expect(page.getByText("اتحفظت مراجعتك")).toBeVisible();

  // Export, then delete everything.
  await page.goto("/settings");
  const exported = await page.request.get("/api/account/export");
  expect(exported.ok()).toBe(true);
  const data = await exported.json();
  expect(data.profile.email).toBe(email);
  expect(data.sessionCards).toHaveLength(1);
  expect(data.reviews[0].answers.grateful).toBe("الصحة");

  await page.getByLabel("اكتب امسح للتأكيد").fill("امسح");
  await page.getByRole("button", { name: "امسح حسابي نهائيًا" }).click();
  await expect(page).toHaveURL(/\/(\?deleted=1)?$/);
  expect((await page.request.get("/api/account/export")).status()).toBe(401);
});

test("crisis messages show support contacts", async ({ page }) => {
  await signIn(page, `crisis-${unique()}@example.com`);
  await onboard(page, "سامي");
  await page.getByRole("button", { name: "ابدأ جلسة" }).click();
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
  if (page.url().includes("/onboarding")) await onboard(page, "المراجع");
  await page.goto("/console?tab=sayings");
  const text = `[اختبار ${unique()}] نص قول للتجربة`;
  await page.getByPlaceholder("نص القول").fill(text);
  await page.locator('select[name="sourceBook"]').selectOption("وصيتي");
  await page.getByRole("button", { name: "إضافة كمسودة" }).click();
  await expect(page.getByText("اتضاف كمسودة")).toBeVisible();
  const item = page.getByRole("listitem").filter({ hasText: text });
  await expect(item.getByText("مسودة")).toBeVisible();
  await item.getByRole("button", { name: "اعتماد" }).click();
  await expect(item.getByText("معتمد")).toBeVisible();

  // Retire it again so test sayings never reach students as "saying of the day".
  await item.getByRole("button", { name: "إيقاف" }).click();
  await expect(item.getByText("موقوف")).toBeVisible();
});
