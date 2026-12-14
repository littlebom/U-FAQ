import { expect, type Browser, type Page } from "@playwright/test";
import Redis from "ioredis";
import { E2E_ENV } from "../playwright.config";
import { waitForQuestionLink } from "./mailpit";
import { adminApi, signInAsAdmin } from "./staff";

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
 * The question limits (5 an hour per client, 3 per address, 20 attempts per 10 minutes) outlive a run in Redis, and the
 * E2E server may see every request as one client: a rerun within the hour would be refused. Their counters are removed
 * in the E2E database (db 14) only, and refused for any other: this deletes keys. "rl:" is RATE_LIMIT_KEY_PREFIX
 * (src/shared/lib/infra/rate-limit.ts), spelled here because that module reads the environment on import; every
 * question key starts with "ask-".
 */
export async function clearQuestionLimits(redisUrl = E2E_ENV.REDIS_URL): Promise<void> {
  if (!/\/14$/.test(redisUrl)) throw new Error("clearQuestionLimits runs only against the E2E Redis database (db 14)");
  const client = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1 });
  try {
    await client.connect();
    let cursor = "0";
    do {
      const [next, keys] = await client.scan(cursor, "MATCH", "rl:ask-*", "COUNT", 500);
      cursor = next;
      if (keys.length > 0) await client.del(...keys);
    } while (cursor !== "0");
  } finally {
    client.disconnect();
  }
}

/**
 * A visitor who is not signed in asks in Thai (mode OPEN), opens the emailed link and presses "ยืนยันคำถาม".
 * Returns the asker's link; the question is OPEN at the desk afterwards. `file` is attached when given.
 */
export async function askAnonymously(
  page: Page,
  { title, email, file }: { title: string; email: string; file?: { name: string; mimeType: string; buffer: Buffer } },
): Promise<string> {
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

  const link = await waitForQuestionLink(email);
  await page.goto(link);
  await page.getByRole("button", { name: "ยืนยันคำถาม" }).click();
  await expect(page.getByTestId("qtrack-status-chip")).toHaveText("เจ้าหน้าที่ได้รับแล้ว");
  return link;
}

/** The question id inside an asker's link (`…/questions/<id>.<signature>`). */
export const questionIdOf = (link: string): string => /\/questions\/([0-9a-f-]{36})\./.exec(link)![1];
