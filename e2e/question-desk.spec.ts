import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { waitForDeskLink, waitForMail } from "./mailpit";
import { askAnonymously, clearQuestionLimits, PNG, questionIdOf, setMode } from "./questions-helpers";
import { E2E_STAFF, E2E_SUPERVISOR, lowerStaffAccount, makeSupervisor, signIn, signInAsAdmin } from "./staff";

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  await clearQuestionLimits();
  const context = await browser.newContext();
  const page = await context.newPage();
  await signInAsAdmin(page);
  await lowerStaffAccount(page);
  await makeSupervisor(page);
  await context.close();
});

test.afterAll(async ({ browser }) => {
  // Other specs expect a closed question system.
  await setMode(browser, "CLOSED", false);
});

/**
 * The asker's page allows 10 views a minute per client (QUESTION_LIMITS.link), and every page of this run comes from
 * one client: the counters are cleared before each visit of an asker, so three tests in a row stay under it.
 */
async function askerOpens(browser: Browser, link: string): Promise<{ context: BrowserContext; page: Page }> {
  await clearQuestionLimits();
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(link);
  return { context, page };
}

/** A visitor in a context of their own asks and confirms; returns the asker's link and the question id. */
async function visitorAsks(browser: Browser, title: string, email: string, withFile = false) {
  await clearQuestionLimits();
  const context = await browser.newContext();
  const page = await context.newPage();
  const link = await askAnonymously(page, { title, email, file: withFile ? { name: "หลักฐาน.png", mimeType: "image/png", buffer: PNG } : undefined });
  await context.close();
  return { link, id: questionIdOf(link) };
}

/** A new context signed in as `account` on `/admin/questions`. */
async function staffContext(browser: Browser, account: { email: string; password: string }): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, account, "/admin/questions");
  return { context, page };
}

/** The status chip beside the question page's heading. */
const deskStatus = (page: Page) => page.locator("h1 + .st");

/** On the question page: picks E2E Staff in "ผู้ตอบ" and presses "มอบหมาย". */
async function assignToStaff(page: Page): Promise<void> {
  const select = page.getByTestId("desk-assignee");
  const value = await select.locator("option", { hasText: E2E_STAFF.name }).getAttribute("value");
  await select.selectOption(value!);
  await page.getByRole("button", { name: "มอบหมาย", exact: true }).click();
  await expect(deskStatus(page)).toHaveText("กำลังตอบ");
  await expect(page.getByTestId("desk-done")).toHaveText("มอบหมายแล้ว");
}

/** Types at the end of the answer editor. */
async function typeAnswer(page: Page, text: string): Promise<void> {
  const editor = page.getByRole("textbox", { name: "เนื้อหาคำตอบ" });
  await editor.click();
  await page.keyboard.press("End");
  await page.keyboard.type(text);
}

/** Presses "บันทึกร่าง" and waits for the server to answer the save. */
async function saveAndWait(page: Page): Promise<void> {
  const saved = page.waitForResponse((res) => res.request().method() === "PUT" && res.url().endsWith("/draft"));
  await page.getByRole("button", { name: "บันทึกร่าง" }).click();
  expect((await saved).status()).toBe(200);
}

/** Presses a button that asks for confirmation, and accepts. */
async function pressConfirmed(page: Page, name: string): Promise<void> {
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name, exact: true }).click();
}

test("open mode, sent at once: assign, answer, the asker reads it", async ({ page, browser }) => {
  await setMode(browser, "OPEN", false);
  const stamp = Date.now();
  const title = `ขอใบรับรองการเป็นนักศึกษา ${stamp}`;
  const email = `asker-desk-${stamp}@example.com`;
  const { link, id } = await visitorAsks(browser, title, email, true);
  const deskLink = await waitForDeskLink(E2E_SUPERVISOR.email, id);
  expect(new URL(deskLink).pathname).toBe(`/admin/questions/${id}`);

  // The supervisor: the question waits in "รอมอบหมาย", and the menu entry counts the work.
  await signIn(page, E2E_SUPERVISOR, "/admin/questions");
  const tabs = page.getByRole("navigation", { name: "กลุ่มคำถาม" });
  await expect(tabs.getByRole("link", { name: "รอมอบหมาย" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("admin-sidebar").getByTestId("nav-questions")).toHaveText(/^\d+\+?$/);
  await page.getByRole("row").filter({ hasText: title }).getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`/admin/questions/${id}$`));
  await expect(page.getByTestId("desk-question")).toContainText("สมชาย ทดสอบ");
  await expect(deskStatus(page)).toHaveText("รอมอบหมาย");
  const download = page.waitForEvent("download");
  await page.getByTestId("desk-files").getByRole("link", { name: "หลักฐาน.png" }).click();
  expect((await download).suggestedFilename()).toBe("หลักฐาน.png");
  // The live regions are in the accessibility tree while still empty, so that what they announce later is heard.
  await expect(page.getByTestId("question-desk").getByRole("status")).toHaveCount(1);
  await expect(page.getByTestId("question-desk").getByRole("alert")).toHaveCount(1);

  // What a staff member will not see, present for the supervisor.
  await expect(page.getByRole("button", { name: "มอบหมาย", exact: true })).toBeVisible();
  await expect(page.getByText("ปิดคำถามโดยไม่ตอบ")).toBeVisible();
  await assignToStaff(page);
  await expect(page.getByTestId("desk-event-ASSIGNED")).toContainText("มอบหมายผู้ตอบ");

  // The staff member: the list opens on "งานของฉัน", with no "รอมอบหมาย", even when asked for it.
  const staff = await staffContext(browser, E2E_STAFF);
  const staffTabs = staff.page.getByRole("navigation", { name: "กลุ่มคำถาม" });
  await expect(staffTabs.getByRole("link", { name: "งานของฉัน" })).toHaveAttribute("aria-current", "page");
  await expect(staffTabs.getByRole("link", { name: "รอมอบหมาย" })).toHaveCount(0);
  await staff.page.goto("/admin/questions?tab=open");
  await expect(staffTabs.getByRole("link", { name: "งานของฉัน" })).toHaveAttribute("aria-current", "page");
  await expect(staffTabs.getByRole("link", { name: "รอมอบหมาย" })).toHaveCount(0);
  await staff.page.getByRole("row").filter({ hasText: title }).getByRole("link").click();
  await expect(deskStatus(staff.page)).toHaveText("กำลังตอบ");
  await expect(staff.page.getByRole("textbox", { name: "เนื้อหาคำตอบ" })).toBeVisible();
  await expect(staff.page.getByRole("button", { name: "มอบหมาย", exact: true })).toHaveCount(0);
  await expect(staff.page.getByText("ปิดคำถามโดยไม่ตอบ")).toHaveCount(0);

  // A saved draft stays in the editor without a reload, through the page's refresh, and more can be typed and saved.
  const editor = staff.page.getByRole("textbox", { name: "เนื้อหาคำตอบ" });
  const saveDraft = staff.page.getByRole("button", { name: "บันทึกร่าง" });
  const firstPart = `ใช้บัตรนักศึกษาและสำเนาบัตรประชาชน ${stamp}`;
  await typeAnswer(staff.page, firstPart);
  await saveAndWait(staff.page);
  await expect(staff.page.getByTestId("desk-done")).toHaveText("บันทึกร่างแล้ว");
  await expect(saveDraft).toBeEnabled();
  await expect(editor).toContainText(firstPart);
  const secondPart = ` ยื่นที่ชั้น 2 ${stamp}`;
  await typeAnswer(staff.page, secondPart);
  await saveAndWait(staff.page);
  await expect(saveDraft).toBeEnabled();
  const answer = `${firstPart}${secondPart}`;
  await expect(editor).toContainText(answer);
  await pressConfirmed(staff.page, "ส่งคำตอบ");
  await expect(deskStatus(staff.page)).toHaveText("ตอบแล้ว");
  await expect(staff.page.getByTestId("desk-done")).toHaveText("ส่งคำตอบแล้ว");
  await expect(staff.page.getByTestId("desk-answer-body")).toContainText(answer);
  await staff.context.close();

  // The asker: the answer email, and the answer on the question's page.
  await waitForMail(email, /ได้รับคำตอบแล้ว/);
  const { context: asker, page: askerPage } = await askerOpens(browser, link);
  await expect(askerPage.getByTestId("qtrack-status-chip")).toHaveText("ตอบแล้ว");
  await expect(askerPage.getByTestId("qtrack-answer-body")).toContainText(answer);
  await asker.close();

  // The supervisor: the question is answered, and the worker reports the email as sent.
  await page.goto("/admin/questions?tab=answered");
  await page.getByRole("row").filter({ hasText: title }).getByRole("link").click();
  await expect(page.getByTestId("desk-email")).toContainText("อีเมลถึงผู้ถาม");
  await expect
    .poll(async () => {
      await page.reload();
      return page.getByTestId("desk-email-status").textContent();
    })
    .toBe("ส่งแล้ว");
});

test("review before sending: return with a note, correct, approve", async ({ page, browser }) => {
  await setMode(browser, "OPEN", true);
  const stamp = Date.now();
  const title = `ขอผ่อนผันค่าเทอม ${stamp}`;
  const email = `asker-review-${stamp}@example.com`;
  const { link, id } = await visitorAsks(browser, title, email);

  await signIn(page, E2E_SUPERVISOR, `/admin/questions/${id}`);
  await assignToStaff(page);

  const staff = await staffContext(browser, E2E_STAFF);
  await staff.page.goto(`/admin/questions/${id}`);
  const first = `ยื่นคำร้องที่กองคลัง ${stamp}`;
  await typeAnswer(staff.page, first);
  await expect(staff.page.getByRole("button", { name: "ส่งคำตอบ", exact: true })).toHaveCount(0);
  await pressConfirmed(staff.page, "ส่งให้หัวหน้างานตรวจ");
  await expect(deskStatus(staff.page)).toHaveText("รอตรวจ");
  await expect(staff.page.getByTestId("desk-answer-waiting")).toHaveText("คำตอบนี้รอหัวหน้างานตรวจ");

  // While the answer waits for review, the asker sees no answer.
  const waiting = await askerOpens(browser, link);
  await expect(waiting.page.getByTestId("qtrack-status-chip")).toBeVisible();
  await expect(waiting.page.getByTestId("qtrack-answer-body")).toHaveCount(0);
  await expect(waiting.page.getByText(first)).toHaveCount(0);
  await waiting.context.close();

  // The supervisor returns it with a note.
  await page.goto("/admin/questions?tab=review");
  await page.getByRole("row").filter({ hasText: title }).getByRole("link").click();
  await expect(deskStatus(page)).toHaveText("รอตรวจ");
  await expect(page.getByRole("textbox", { name: "เนื้อหาคำตอบ" })).toContainText(first);
  await expect(page.getByRole("button", { name: "อนุมัติและส่ง" })).toBeVisible();
  const note = `กรุณาระบุเวลาทำการด้วย ${stamp}`;
  await page.getByLabel("หมายเหตุถึงผู้ตอบ").fill(note);
  await page.getByRole("button", { name: "ส่งกลับ", exact: true }).click();
  await expect(deskStatus(page)).toHaveText("กำลังตอบ");
  await expect(page.getByRole("button", { name: "อนุมัติและส่ง" })).toHaveCount(0);

  // The staff member sees the note above the editor, corrects the answer and sends it for review again.
  await staff.page.reload();
  await expect(staff.page.getByTestId("desk-review-note")).toContainText(note);
  const correction = ` เวลาทำการ 8.30–16.30 น. ${stamp}`;
  await typeAnswer(staff.page, correction);
  await pressConfirmed(staff.page, "ส่งให้หัวหน้างานตรวจ");
  await expect(deskStatus(staff.page)).toHaveText("รอตรวจ");
  await staff.context.close();

  // The supervisor approves without touching the editor: the server sends the stored, corrected answer.
  await page.reload();
  await expect(page.getByRole("textbox", { name: "เนื้อหาคำตอบ" })).toContainText(correction.trim());
  await pressConfirmed(page, "อนุมัติและส่ง");
  await expect(deskStatus(page)).toHaveText("ตอบแล้ว");
  await expect(page.getByTestId("desk-answer-body")).toContainText(correction.trim());

  const { context: asker, page: askerPage } = await askerOpens(browser, link);
  await expect(askerPage.getByTestId("qtrack-status-chip")).toHaveText("ตอบแล้ว");
  await expect(askerPage.getByTestId("qtrack-answer-body")).toBeVisible();
  await expect(askerPage.getByTestId("qtrack-answer-body")).toContainText(first);
  await expect(askerPage.getByTestId("qtrack-answer-body")).toContainText(correction.trim());
  await asker.close();
});

test("close without an answer: the asker sees the message", async ({ page, browser }) => {
  await setMode(browser, "OPEN", false);
  const stamp = Date.now();
  const title = `ขอสูตรอาหาร ${stamp}`;
  const { link, id } = await visitorAsks(browser, title, `asker-close-${stamp}@example.com`);

  await signIn(page, E2E_SUPERVISOR, `/admin/questions/${id}`);
  await expect(deskStatus(page)).toHaveText("รอมอบหมาย");
  await page.getByText("ปิดคำถามโดยไม่ตอบ").click();
  await page.getByTestId("desk-close-reason").selectOption({ label: "อยู่นอกขอบเขตงาน" });
  const message = `เรื่องนี้อยู่นอกงานของสำนักทะเบียน ${stamp}`;
  await page.getByLabel("ข้อความถึงผู้ถาม (ไม่บังคับ)").fill(message);
  await expect(page.getByTestId("desk-close-notify")).toBeChecked();
  await expect(page.getByTestId("desk-close")).toBeVisible();
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByTestId("desk-close").click();
  await expect(deskStatus(page)).toHaveText("ปิดแล้ว");
  await expect(page.getByTestId("desk-close")).toHaveCount(0);
  await expect(page.getByTestId("desk-closed")).toContainText("อยู่นอกขอบเขตงาน");

  const { context: asker, page: askerPage } = await askerOpens(browser, link);
  await expect(askerPage.getByTestId("qtrack-status-chip")).toHaveText("ปิดแล้ว");
  await expect(askerPage.getByTestId("qtrack-closed-note")).toHaveText(message);
  await asker.close();
});
