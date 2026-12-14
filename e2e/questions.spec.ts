import { expect, test, type Browser, type Page } from "@playwright/test";
import { waitForQuestionLink } from "./mailpit";
import { adminApi, signInAsAdmin } from "./staff";

const QUESTION_SETTINGS_API = "/api/v1/admin/settings/questions";
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

/** Sets the question mode through the admin API, in a browser context of its own. */
async function setMode(browser: Browser, questionMode: "OPEN" | "LOGIN" | "CLOSED"): Promise<void> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signInAsAdmin(page, "/admin/settings");
  await adminApi(page, "put", QUESTION_SETTINGS_API, { questionMode, answerReview: false });
  await context.close();
}

/** A published Thai article, made through the admin API in a context of its own: its Portal path. */
async function publishArticle(browser: Browser): Promise<string> {
  const stamp = Date.now();
  const context = await browser.newContext();
  const page = await context.newPage();
  await signInAsAdmin(page);
  const category = await adminApi<{ id: string }>(page, "post", "/api/v1/admin/categories", { slug: `e2e-ask-${stamp}`, th: { name: `หมวดถาม ${stamp}` } });
  const article = await adminApi<{ th: { slug: string } }>(page, "post", "/api/v1/admin/articles", {
    categoryId: category.id,
    th: { title: `บทความทดสอบทางเข้า ${stamp}`, content: "<p>เนื้อหาทดสอบ</p>", status: "PUBLISHED" },
  });
  await context.close();
  return `/th/a/${encodeURIComponent(article.th.slug)}`;
}

const fillQuestion = async (page: Page, title: string) => {
  await page.getByLabel("หัวข้อคำถาม").fill(title);
  await page.getByLabel("รายละเอียด").fill("ต้องใช้เอกสารอะไรบ้างครับ\nขอบคุณครับ");
};

test.afterAll(async ({ browser }) => {
  // Other specs expect a closed question system.
  await setMode(browser, "CLOSED");
});

test("open mode: a visitor asks with a file, confirms from the email and follows the question", async ({ page, browser }) => {
  await setMode(browser, "OPEN");
  const email = `asker-${Date.now()}@example.com`;
  const title = `ขอใบรับรองการเป็นนักศึกษา ${Date.now()}`;

  await page.goto("/th");
  await page.getByTestId("ask-entry").getByRole("link", { name: "ถามเจ้าหน้าที่" }).click();
  await expect(page).toHaveURL(/\/th\/ask$/);

  await fillQuestion(page, title);
  await page.getByLabel("ชื่อของคุณ").fill("สมชาย ทดสอบ");
  await page.getByLabel("อีเมลของคุณ").fill(email);
  await page.getByTestId("ask-file-input").setInputFiles({ name: "หลักฐาน.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByTestId("ask-files")).toContainText("หลักฐาน.png");
  await page.getByRole("button", { name: "ส่งคำถาม" }).click();
  await expect(page.getByTestId("ask-sent")).toContainText("ตรวจกล่องอีเมลของคุณ");
  await expect(page.getByTestId("ask-sent")).toContainText(email);

  const link = await waitForQuestionLink(email);
  const response = await page.goto(link);
  expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  await expect(page.getByTestId("qtrack-status-chip")).toHaveText("รอยืนยันอีเมล");
  await expect(page.getByRole("heading", { level: 2, name: title })).toBeVisible();
  // Opening the link alone confirms nothing: the body and the files stay hidden until the click.
  await expect(page.getByTestId("qtrack-body")).toHaveCount(0);
  await expect(page.getByTestId("qtrack-files")).toHaveCount(0);

  await page.getByTestId("verify-question").click();
  await expect(page.getByTestId("qtrack-status-chip")).toHaveText("เจ้าหน้าที่ได้รับแล้ว");
  await expect(page.getByTestId("qtrack-number")).toHaveText(/^เลขอ้างอิง #\d+$/);
  await expect(page.getByTestId("qtrack-body")).toContainText("ขอบคุณครับ");

  const download = page.waitForEvent("download");
  await page.getByTestId("qtrack-files").getByRole("link", { name: "หลักฐาน.png" }).click();
  expect((await download).suggestedFilename()).toBe("หลักฐาน.png");

  await page.goto(link);
  await expect(page.getByTestId("qtrack")).toBeVisible();
  const wrong = await page.goto(`${link}x`);
  expect(wrong?.status()).toBe(404);
  await expect(page.getByTestId("qtrack")).toHaveCount(0);
  // A link segment that is still a malformed escape once Next has decoded it is a wrong link too, not a server error.
  // (A raw `%E0%A4%A` never reaches the page: Next answers it with 400 itself.)
  const malformed = await page.goto(`${link.slice(0, link.lastIndexOf("/") + 1)}%25E0%25A4%25A`);
  expect(malformed?.status()).toBe(404);
});

test("the form refuses a file that is not an image or a PDF, whatever its name says", async ({ page, browser }) => {
  await setMode(browser, "OPEN");
  await page.goto("/th/ask");
  await fillQuestion(page, "ทดสอบไฟล์ที่ไม่อนุญาต");
  await page.getByLabel("ชื่อของคุณ").fill("สมชาย");
  await page.getByLabel("อีเมลของคุณ").fill(`asker-${Date.now()}@example.com`);
  await page.getByTestId("ask-file-input").setInputFiles({ name: "fake.png", mimeType: "image/png", buffer: Buffer.from("MZ not an image") });
  await page.getByRole("button", { name: "ส่งคำถาม" }).click();
  await expect(page.getByTestId("ask-problem")).toHaveText("แนบได้เฉพาะไฟล์ JPEG, PNG, WebP และ PDF");
});

test("open mode shows the entry and the form; login mode sends a visitor to sign in; closed mode hides both", async ({ page, browser }) => {
  const article = await publishArticle(browser);
  const search = `/th/search?q=${encodeURIComponent("ทุนการศึกษา")}`;
  await setMode(browser, "OPEN");
  await page.goto("/th/ask");
  await expect(page.getByTestId("ask-form")).toBeVisible();
  for (const path of ["/th", search, article]) {
    await page.goto(path);
    await expect(page.getByTestId("ask-entry"), path).toBeVisible();
  }

  await setMode(browser, "LOGIN");
  await page.goto("/th/ask");
  await expect(page).toHaveURL(/\/th\/login\?callbackURL=%2Fth%2Fask$/);

  await setMode(browser, "CLOSED");
  for (const path of ["/th", search, article]) {
    await page.goto(path);
    await expect(page.getByTestId("ask-entry"), path).toHaveCount(0);
  }
  await page.goto("/th/ask");
  await expect(page.getByRole("heading", { level: 1, name: "ขณะนี้ปิดรับคำถาม" })).toBeVisible();
  await expect(page.getByTestId("ask-form")).toHaveCount(0);
});
