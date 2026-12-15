import { expect, test, type Browser, type Page } from "@playwright/test";
import { adminApi, signInAsAdmin } from "./staff";

const CHAT_SETTINGS = "/api/v1/admin/settings/chat";
const QUESTION_SETTINGS = "/api/v1/admin/settings/questions";
type Saved = { id: string; th: { slug: string } };
type QuestionSettings = { questionMode: "OPEN" | "LOGIN" | "CLOSED"; answerReview: boolean };

/** Runs `work` with a page signed in as the admin, in a browser context of its own. */
async function asAdmin<T>(browser: Browser, work: (page: Page) => Promise<T>): Promise<T> {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await signInAsAdmin(page, "/admin/settings");
    return await work(page);
  } finally {
    await context.close();
  }
}

/** Switches the chatbot on or off through the admin API, in a browser context of its own. */
async function setChat(browser: Browser, chatEnabled: boolean): Promise<void> {
  await asAdmin(browser, (page) => adminApi(page, "put", CHAT_SETTINGS, { chatEnabled, chatDailyLimit: 2000 }));
}

/** Publishes one Thai article and waits until the worker has indexed it. */
async function publishIndexed(admin: Page, stamp: number): Promise<Saved> {
  const category = await adminApi<{ id: string }>(admin, "post", "/api/v1/admin/categories", { slug: `e2e-chat-${stamp}`, th: { name: `หมวดแชต ${stamp}` } });
  const article = await adminApi<Saved>(admin, "post", "/api/v1/admin/articles", {
    categoryId: category.id,
    th: { title: `ลงทะเบียนเรียน ${stamp}`, content: `<p>ขั้นตอนการลงทะเบียนเรียนออนไลน์ รหัส ${stamp}</p>`, status: "PUBLISHED" },
  });
  await admin.goto(`/admin/articles?categoryId=${category.id}`);
  await expect
    .poll(
      async () => {
        await admin.reload();
        return admin.getByTestId(`index-${article.id}-th`).textContent();
      },
      { timeout: 30_000 },
    )
    .toContain("พร้อมค้นหา");
  return article;
}

/** The digits of `stamp` as the letters a to j. */
const lettersOf = (stamp: number) => String(stamp).replace(/\d/g, (digit) => "abcdefghij"[Number(digit)]);

const ask = async (page: Page, text: string) => {
  const box = page.getByTestId("chat-input");
  await box.fill(text);
  await box.press("Enter");
};

test.describe.serial("the chatbot in the Portal", () => {
  /** The question settings before this file, put back at its end: the hand-over needs questions not CLOSED. */
  let questionsBefore: QuestionSettings | null = null;

  test.beforeAll(async ({ browser }) => {
    await asAdmin(browser, async (page) => {
      const response = await page.request.get(QUESTION_SETTINGS);
      if (!response.ok()) throw new Error(`GET ${QUESTION_SETTINGS} answered ${response.status()}`);
      const { data } = (await response.json()) as { data: QuestionSettings };
      questionsBefore = { questionMode: data.questionMode, answerReview: data.answerReview };
      // OPEN: a visitor who is not signed in reaches the ask form and is offered the hand-over.
      await adminApi(page, "put", QUESTION_SETTINGS, { questionMode: "OPEN", answerReview: data.answerReview });
    });
  });

  test.afterAll(async ({ browser }) => {
    try {
      await setChat(browser, false);
    } finally {
      if (questionsBefore) {
        const restore = questionsBefore;
        await asAdmin(browser, (page) => adminApi(page, "put", QUESTION_SETTINGS, restore));
      }
    }
  });

  test("while it is off there is no button and no page", async ({ browser, page }) => {
    await setChat(browser, false);
    await page.goto("/th");
    await expect(page.getByTestId("chat-launcher")).toHaveCount(0);
    const response = await page.goto("/th/chat");
    expect(response?.status()).toBe(404);
  });

  test("a visitor asks from the floating panel, marks the answer, keeps the conversation across pages and hands a question to staff", async ({ page, browser }) => {
    test.setTimeout(150_000);
    const stamp = Date.now();
    const adminContext = await browser.newContext();
    const admin = await adminContext.newPage();
    await signInAsAdmin(admin);
    const article = await publishIndexed(admin, stamp);
    await adminContext.close();
    await setChat(browser, true);

    await page.goto("/th");
    await page.getByTestId("chat-launcher").click();
    const panel = page.getByTestId("chat-panel");
    await expect(panel).toContainText("คำตอบอาจผิดได้");
    // From 640px up the panel sits beside the page and is not modal.
    await expect(panel).not.toHaveAttribute("aria-modal");

    await ask(page, `ลงทะเบียนเรียน ${stamp}`);
    const answer = panel.getByTestId("chat-answer").first();
    await expect(answer).toContainText("[fake]", { timeout: 30_000 });
    const source = answer.getByRole("link", { name: `ลงทะเบียนเรียน ${stamp}` });
    await expect(source).toHaveAttribute("href", `/th/a/${encodeURIComponent(article.th.slug)}`);
    const useful = answer.getByRole("button", { name: "มีประโยชน์", exact: true });
    const marked = page.waitForResponse((response) => /\/api\/v1\/public\/chat\/turns\/[^/]+\/feedback$/.test(response.url()) && response.request().method() === "PUT");
    await useful.click();
    expect((await marked).ok()).toBe(true);
    await expect(useful).toHaveAttribute("aria-pressed", "true");

    // A link in the panel goes to its page and closes the panel (hidden, not unmounted).
    await source.click();
    await expect(page).toHaveURL(new RegExp(`/th/a/${encodeURIComponent(article.th.slug)}$`));
    await expect(panel).toBeHidden();

    // A fresh load of a Portal page: the conversation and the mark come back from the server.
    await page.reload();
    await expect(page.getByTestId("chat-panel")).toHaveCount(0);
    await page.getByTestId("chat-launcher").click();
    await expect(page.getByTestId("chat-answer").first()).toContainText("[fake]");
    await expect(page.getByTestId("chat-answer").first().getByRole("button", { name: "มีประโยชน์", exact: true })).toHaveAttribute("aria-pressed", "true");

    // Nothing in the articles: the ask form opens with the person's own words as its subject, and no text in the URL.
    // The stamp is spelled in letters: its digits would share the fake embedding's trigrams with the article's title.
    const nonsense = `zzzz qqqq ${lettersOf(stamp)}`;
    await ask(page, nonsense);
    const none = page.getByTestId("chat-no-answer");
    await expect(none).toContainText("ไม่พบข้อมูลเรื่องนี้ในบทความ", { timeout: 30_000 });
    await none.getByRole("link", { name: "ส่งคำถามถึงเจ้าหน้าที่" }).click();
    await expect(page).toHaveURL(/\/th\/ask$/);
    await expect(page.getByLabel("หัวข้อคำถาม")).toHaveValue(nonsense);
    await expect(page.getByTestId("chat-panel")).toBeHidden();

    // The same hand-over from the panel on the ask page itself: the form is not mounted again, and still takes it.
    await page.reload();
    const subject = page.getByLabel("หัวข้อคำถาม");
    await expect(subject).toHaveValue("");
    await page.getByTestId("chat-launcher").click();
    const again = `${nonsense} xxxx`;
    await ask(page, again);
    const noneHere = page.getByTestId("chat-panel").getByTestId("chat-no-answer").last();
    await expect(noneHere).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("chat-panel").getByTestId("chat-no-answer")).toHaveCount(2);
    await noneHere.getByRole("link", { name: "ส่งคำถามถึงเจ้าหน้าที่" }).click();
    await expect(subject).toHaveValue(again);
    await expect(page).toHaveURL(/\/th\/ask$/);
    await expect(page.getByTestId("chat-panel")).toBeHidden();

    // The full page shows the same conversation and has no floating button; nor has the sign-in page.
    await page.goto("/th/chat");
    await expect(page.getByTestId("chat-launcher")).toHaveCount(0);
    await expect(page.getByTestId("chat-answer").first()).toContainText("[fake]");
    await expect(page.getByTestId("chat-no-answer").first()).toBeVisible();
    await expect(page.getByTestId("my-conversations")).toHaveCount(0);

    // A new conversation can be started before the 20th question: the thread empties and the box is ready.
    await page.getByRole("button", { name: "เริ่มบทสนทนาใหม่" }).click();
    await expect(page.getByTestId("chat-answer")).toHaveCount(0);
    await expect(page.getByTestId("chat-no-answer")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "เริ่มบทสนทนาใหม่" })).toHaveCount(0);
    await expect(page.getByTestId("chat-input")).toBeEnabled();
    await page.goto("/th/login");
    await expect(page.getByTestId("chat-launcher")).toHaveCount(0);
  });

  test("a signed-in person finds the conversation in their list, reopens it and deletes it", async ({ page, browser }) => {
    test.setTimeout(150_000);
    const stamp = Date.now();
    await setChat(browser, true);
    await signInAsAdmin(page);
    await publishIndexed(page, stamp);

    await page.goto("/th/account");
    await page.getByTestId("account-chat").click();
    await expect(page).toHaveURL(/\/th\/chat$/);
    await ask(page, `ลงทะเบียนเรียน ${stamp}`);
    await expect(page.getByTestId("chat-answer").first()).toContainText("[fake]", { timeout: 30_000 });

    // The list follows the answer without a reload.
    const list = page.getByTestId("my-conversations");
    const row = list.getByRole("link", { name: `ลงทะเบียนเรียน ${stamp}` });
    await expect(row).toBeVisible();
    await row.click();
    await expect(page).toHaveURL(/\/th\/chat\/[0-9a-f-]{36}$/);
    const conversationUrl = page.url();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`ลงทะเบียนเรียน ${stamp}`);
    await expect(page.getByTestId("chat-answer").first()).toContainText("[fake]");

    // Starting over from the page of one conversation goes to the chat page: not an empty thread under the old heading.
    await page.getByRole("button", { name: "เริ่มบทสนทนาใหม่" }).click();
    await expect(page).toHaveURL(/\/th\/chat$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("ผู้ช่วยอัตโนมัติ");
    await expect(page.getByTestId("chat-answer")).toHaveCount(0);
    // Reopened, it is the tab's conversation again.
    await list.getByRole("link", { name: `ลงทะเบียนเรียน ${stamp}` }).click();
    await expect(page).toHaveURL(conversationUrl);
    await expect(page.getByTestId("chat-answer").first()).toContainText("[fake]");

    // Deleting the conversation the thread shows: the row goes, and the thread starts over.
    await page.goto("/th/chat");
    await expect(page.getByTestId("chat-answer").first()).toContainText("[fake]");
    await list.getByRole("button", { name: `ลบบทสนทนา: ลงทะเบียนเรียน ${stamp}` }).click();
    await list.getByRole("button", { name: "ลบ", exact: true }).click();
    await expect(list.getByRole("link", { name: `ลงทะเบียนเรียน ${stamp}` })).toHaveCount(0);
    await expect(page.getByTestId("chat-answer")).toHaveCount(0);
    expect((await page.goto(conversationUrl))?.status()).toBe(404);

    // Someone who is not signed in is sent to sign in, and never sees the conversation; a malformed id is a 404.
    const visitorContext = await browser.newContext();
    const visitor = await visitorContext.newPage();
    await visitor.goto(conversationUrl);
    await expect(visitor).toHaveURL(/\/th\/login\?callbackURL=/);
    await expect(visitor.getByTestId("chat-answer")).toHaveCount(0);
    expect((await visitor.goto("/th/chat/not-a-uuid"))?.status()).toBe(404);
    await visitorContext.close();
  });

  test("below 640px the panel covers the screen, is modal and keeps Tab inside", async ({ browser }) => {
    await setChat(browser, true);
    const context = await browser.newContext({ viewport: { width: 375, height: 740 }, isMobile: true, hasTouch: true });
    try {
      const page = await context.newPage();
      await page.goto("/th");
      await page.getByTestId("chat-launcher").click();
      const panel = page.getByTestId("chat-panel");
      await expect(panel).toHaveAttribute("aria-modal", "true");
      const box = page.getByTestId("chat-input");
      await expect(box).toBeFocused();
      // The box's text is 16px on a touch screen, so the phone does not zoom the page when it takes the focus.
      expect(await box.evaluate((element) => getComputedStyle(element).fontSize)).toBe("16px");
      const focusInside = () => panel.evaluate((element) => element.contains(document.activeElement));
      for (let step = 0; step < 8; step++) {
        await page.keyboard.press("Tab");
        expect(await focusInside(), `Tab ${step + 1}`).toBe(true);
      }
      for (let step = 0; step < 8; step++) {
        await page.keyboard.press("Shift+Tab");
        expect(await focusInside(), `Shift+Tab ${step + 1}`).toBe(true);
      }
      await page.keyboard.press("Escape");
      await expect(panel).toBeHidden();
      await expect(page.getByTestId("chat-launcher")).toBeFocused();
    } finally {
      await context.close();
    }
  });
});
