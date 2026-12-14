import { expect, test, type Browser, type Page } from "@playwright/test";
import { waitForDeskLink, waitForMail } from "./mailpit";
import {
  askAnonymously,
  askerOpens,
  assignToStaff,
  clearQuestionLimits,
  deskStatus,
  PNG,
  pressConfirmed,
  questionIdOf,
  setMode,
  staffContext,
  approve,
  returnWithNote,
  sendForReview,
  typeAnswer,
} from "./questions-helpers";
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

/** A visitor in a context of their own asks and confirms; returns the asker's link and the question id. */
async function visitorAsks(browser: Browser, title: string, email: string, withFile = false) {
  await clearQuestionLimits();
  const context = await browser.newContext();
  const page = await context.newPage();
  const link = await askAnonymously(page, { title, email, file: withFile ? { name: "หลักฐาน.png", mimeType: "image/png", buffer: PNG } : undefined });
  await context.close();
  return { link, id: questionIdOf(link) };
}

/** Presses "บันทึกร่าง" and waits for the server to answer the save. */
async function saveAndWait(page: Page): Promise<void> {
  const saved = page.waitForResponse((res) => res.request().method() === "PUT" && res.url().endsWith("/draft"));
  await page.getByRole("button", { name: "บันทึกร่าง" }).click();
  expect((await saved).status()).toBe(200);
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

  // The admin home's "คำถาม" card counts the question in "รอมอบหมาย", and the number leads to that tab.
  await page.goto("/admin");
  const card = page.getByTestId("dash-questions");
  await expect(card.getByRole("heading", { name: "คำถาม", exact: true })).toBeVisible();
  await expect(card.getByTestId("dash-questions-open")).toHaveText(/^[1-9][\d,]*$/);
  await card.getByRole("link", { name: /^รอมอบหมาย: / }).click();
  await expect(page).toHaveURL(/\/admin\/questions\?tab=open$/);
  await expect(tabs.getByRole("link", { name: "รอมอบหมาย" })).toHaveAttribute("aria-current", "page");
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

  // The asker: the answer email, and the answer on the question's page.
  await waitForMail(email, /ได้รับคำตอบแล้ว/);
  const { context: asker, page: askerPage } = await askerOpens(browser, link);
  await expect(askerPage.getByTestId("qtrack-status-chip")).toHaveText("ตอบแล้ว");
  await expect(askerPage.getByTestId("qtrack-answer-body")).toContainText(answer);
  await asker.close();

  // The staff member who answered turns the question into a draft FAQ article (spec 2 §13, E2E 1).
  await staff.page.reload();
  const convert = staff.page.getByTestId("desk-convert-panel");
  await expect(convert.getByRole("heading", { name: "บทความ FAQ" })).toBeVisible();
  await convert.getByRole("link", { name: "แปลงเป็น FAQ" }).click();
  await expect(staff.page).toHaveURL(new RegExp(`/admin/articles/new\\?fromQuestion=${id}$`));
  await expect(staff.page.getByTestId("article-seed-notice")).toBeVisible();
  const th = staff.page.getByTestId("panel-th");
  await expect(th.getByLabel("ชื่อเรื่อง")).toHaveValue(title);
  await expect(th.getByRole("textbox", { name: "เนื้อหา (ภาษาไทย)" })).toContainText(answer);
  await staff.page.getByRole("button", { name: "บันทึก", exact: true }).click();
  await staff.page.waitForURL(/\/admin\/articles\/[0-9a-f-]{36}$/);
  // The form's own status control: always a draft ("ร่าง").
  const status = th.getByLabel("สถานะ");
  await expect(status).toHaveValue("DRAFT");
  await expect(status.locator("option:checked")).toHaveText("ร่าง");
  await expect(th.getByLabel("ชื่อเรื่อง")).toHaveValue(title);

  // Back on the question: converted, with a link to the article, and no second conversion.
  await staff.page.goto(`/admin/questions/${id}`);
  await expect(convert.getByTestId("desk-converted")).toHaveText("แปลงเป็นบทความแล้ว");
  await expect(convert.getByRole("link", { name: "เปิดบทความ" })).toHaveAttribute("href", /^\/admin\/articles\/[0-9a-f-]{36}$/);
  await expect(staff.page.getByRole("link", { name: "แปลงเป็น FAQ" })).toHaveCount(0);
  await staff.context.close();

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
  await sendForReview(staff.page, first);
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
  await returnWithNote(page, note);

  // The staff member sees the note above the editor, corrects the answer and sends it for review again.
  await staff.page.reload();
  await expect(staff.page.getByTestId("desk-review-note")).toContainText(note);
  const correction = ` เวลาทำการ 8.30–16.30 น. ${stamp}`;
  await sendForReview(staff.page, correction);
  await staff.context.close();

  // The supervisor approves without touching the editor: the server sends the stored, corrected answer.
  await page.reload();
  await expect(page.getByRole("textbox", { name: "เนื้อหาคำตอบ" })).toContainText(correction.trim());
  await approve(page);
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
