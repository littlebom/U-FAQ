import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import Redis from "ioredis";
import { E2E_ENV } from "../playwright.config";
import { waitForMagicLink, waitForQuestionLink } from "./mailpit";
import { adminApi, E2E_STAFF, signIn, signInAsAdmin } from "./staff";

const QUESTION_SETTINGS_API = "/api/v1/admin/settings/questions";

/** A tiny file whose first bytes say PNG: enough for the server's type check. */
export const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

/** Sets the question mode and the review switch through the admin API, in a browser context of its own. */
export async function setMode(browser: Browser, questionMode: "OPEN" | "LOGIN" | "CLOSED", answerReview = false): Promise<void> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signInAsAdmin(page, "/admin/settings");
  await adminApi(page, "put", QUESTION_SETTINGS_API, { questionMode, answerReview });
  await context.close();
}

/**
 * The rate-limit counters outlive a run in Redis, and the E2E server may see every request as one client: a rerun within
 * the hour would be refused. The counters whose key matches `rl:<pattern>` are removed in the E2E database (db 14)
 * only, and refused for any other: this deletes keys. "rl:" is RATE_LIMIT_KEY_PREFIX (src/shared/lib/infra/rate-limit.ts),
 * spelled here because that module reads the environment on import.
 */
export async function clearLimits(pattern: string, redisUrl = E2E_ENV.REDIS_URL): Promise<void> {
  if (!/\/14$/.test(redisUrl)) throw new Error("clearLimits runs only against the E2E Redis database (db 14)");
  const client = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1 });
  try {
    await client.connect();
    let cursor = "0";
    do {
      const [next, keys] = await client.scan(cursor, "MATCH", `rl:${pattern}`, "COUNT", 500);
      cursor = next;
      if (keys.length > 0) await client.del(...keys);
    } while (cursor !== "0");
  } finally {
    client.disconnect();
  }
}

/** The question limits (5 an hour per client, 3 per address, 20 attempts per 10 minutes): every key starts with "ask-". */
export const clearQuestionLimits = (redisUrl = E2E_ENV.REDIS_URL) => clearLimits("ask-*", redisUrl);

/** The chatbot's hourly counters (`chat:ip:…`, `chat:user:…`, `chat:no-trusted-ip`), in the E2E Redis database only. */
export const clearChatLimits = (redisUrl = E2E_ENV.REDIS_URL) => clearLimits("chat:*", redisUrl);

/**
 * A visitor who is not signed in asks in Thai (mode OPEN) and stops at "check your inbox": the question waits for the
 * address to be confirmed. `file` is attached when given.
 */
export async function askWithoutConfirming(
  page: Page,
  { title, email, file }: { title: string; email: string; file?: { name: string; mimeType: string; buffer: Buffer } },
): Promise<void> {
  await page.goto("/th/ask");
  await page.getByLabel("หัวข้อคำถาม").fill(title);
  await page.getByLabel("รายละเอียด").fill("ต้องใช้เอกสารอะไรบ้างครับ\nขอบคุณครับ");
  await page.getByLabel("ชื่อของคุณ").fill("สมชาย ทดสอบ");
  await page.getByLabel("อีเมลของคุณ").fill(email);
  if (file) {
    await page.getByTestId("ask-file-input").setInputFiles(file);
    await expect(page.getByTestId("ask-files")).toContainText(file.name);
  }
  await page.getByRole("button", { name: "ส่งคำถาม" }).click();
  await expect(page.getByTestId("ask-sent")).toContainText("ตรวจกล่องอีเมลของคุณ");
}

/**
 * A visitor who is not signed in asks in Thai (mode OPEN), opens the emailed link and presses "ยืนยันคำถาม".
 * Returns the asker's link; the question is OPEN at the desk afterwards. `file` is attached when given.
 */
export async function askAnonymously(
  page: Page,
  question: { title: string; email: string; file?: { name: string; mimeType: string; buffer: Buffer } },
): Promise<string> {
  await askWithoutConfirming(page, question);
  const link = await waitForQuestionLink(question.email);
  await page.goto(link);
  await page.getByRole("button", { name: "ยืนยันคำถาม" }).click();
  await expect(page.getByTestId("qtrack-status-chip")).toHaveText("เจ้าหน้าที่ได้รับแล้ว");
  return link;
}

/** The question id inside an asker's link (`…/questions/<id>.<signature>`). */
export const questionIdOf = (link: string): string => /\/questions\/([0-9a-f-]{36})\./.exec(link)![1];

/**
 * Signs `page` in as `email` through the email-link form of the login page (a new address becomes a USER account).
 * Starts from the login page `page` is on, or opens `/th/login` when it is elsewhere.
 */
export async function signInByEmailLink(page: Page, email: string): Promise<void> {
  if (!new URL(page.url(), "http://x").pathname.endsWith("/login")) await page.goto("/th/login");
  // The email-link form is the card's second tab; the password tab (selected on arrival) has its own "อีเมล" field.
  await page.getByRole("tab", { name: "ลิงก์ทางอีเมล" }).click();
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "ส่งลิงก์เข้าสู่ระบบ" }) });
  await form.getByLabel("อีเมล").fill(email);
  await form.getByRole("button", { name: "ส่งลิงก์เข้าสู่ระบบ" }).click();
  await expect(page.getByTestId("magic-link-sent")).toBeVisible();
  await page.goto(await waitForMagicLink(email));
  await page.waitForURL((url) => !url.pathname.startsWith("/api/"));
}

/** A new context signed in as `account` on `/admin/questions`. */
export async function staffContext(browser: Browser, account: { email: string; password: string }): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, account, "/admin/questions");
  return { context, page };
}

/** The status chip beside the question page's heading. */
export const deskStatus = (page: Page) => page.locator("h1 + .st");

/** On the question page: picks E2E Staff in "ผู้ตอบ" and presses "มอบหมาย". */
export async function assignToStaff(page: Page): Promise<void> {
  const select = page.getByTestId("desk-assignee");
  const value = await select.locator("option", { hasText: E2E_STAFF.name }).getAttribute("value");
  await select.selectOption(value!);
  await page.getByRole("button", { name: "มอบหมาย", exact: true }).click();
  await expect(deskStatus(page)).toHaveText("กำลังตอบ");
  await expect(page.getByTestId("desk-done")).toHaveText("มอบหมายแล้ว");
}

/** Types at the end of the answer editor. */
export async function typeAnswer(page: Page, text: string): Promise<void> {
  const editor = page.getByRole("textbox", { name: "เนื้อหาคำตอบ" });
  await editor.click();
  await page.keyboard.press("End");
  await page.keyboard.type(text);
}

/** Presses a button that asks for confirmation, and accepts. */
export async function pressConfirmed(page: Page, name: string): Promise<void> {
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name, exact: true }).click();
}

/** The staff member, on the question page, types `text` and sends the answer for review ("รอตรวจ"). */
export async function sendForReview(page: Page, text: string): Promise<void> {
  await typeAnswer(page, text);
  await expect(page.getByRole("button", { name: "ส่งคำตอบ", exact: true })).toHaveCount(0);
  await pressConfirmed(page, "ส่งให้หัวหน้างานตรวจ");
  await expect(deskStatus(page)).toHaveText("รอตรวจ");
}

/** The supervisor, on the question page of an answer in review, returns it to its writer with `note`. */
export async function returnWithNote(page: Page, note: string): Promise<void> {
  await expect(deskStatus(page)).toHaveText("รอตรวจ");
  await page.getByLabel("หมายเหตุถึงผู้ตอบ").fill(note);
  await page.getByRole("button", { name: "ส่งกลับ", exact: true }).click();
  await expect(deskStatus(page)).toHaveText("กำลังตอบ");
  await expect(page.getByRole("button", { name: "อนุมัติและส่ง" })).toHaveCount(0);
}

/** The supervisor, on the question page of an answer in review, approves and sends it. */
export async function approve(page: Page): Promise<void> {
  await pressConfirmed(page, "อนุมัติและส่ง");
  await expect(deskStatus(page)).toHaveText("ตอบแล้ว");
}

/**
 * The asker's page allows 10 views a minute per client (QUESTION_LIMITS.link), and every page of a run comes from one
 * client: the counters are cleared before each visit of an asker.
 */
export async function askerOpens(browser: Browser, link: string): Promise<{ context: BrowserContext; page: Page }> {
  await clearQuestionLimits();
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(link);
  return { context, page };
}
