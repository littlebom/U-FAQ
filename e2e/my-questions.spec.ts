import { expect, test, type Browser } from "@playwright/test";
import { waitForDeskLink, waitForMail } from "./mailpit";
import {
  approve,
  askWithoutConfirming,
  assignToStaff,
  clearQuestionLimits,
  deskStatus,
  returnWithNote,
  sendForReview,
  setMode,
  signInByEmailLink,
  staffContext,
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

/** The id at the end of an account question path (`/th/account/questions/<id>`). */
const ACCOUNT_QUESTION = /\/th\/account\/questions\/([0-9a-f-]{36})$/;

/** A new person, in a context of their own, signed in by an email link: a fresh USER account. */
async function newPerson(browser: Browser, email: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signInByEmailLink(page, email);
  return { context, page };
}

// Spec 2 §13, E2E 2.
test("LOGIN mode, review before sending: the person follows the question in their account", async ({ page, browser }) => {
  await setMode(browser, "LOGIN", true);
  const stamp = Date.now();
  const email = `e2e-user-${stamp}@example.com`;
  const title = `ขอเปลี่ยนกลุ่มเรียน ${stamp}`;

  // Signed out, the form asks for a sign-in first; the email link brings the person back to it.
  const person = await browser.newContext();
  const personPage = await person.newPage();
  await personPage.goto("/th/ask");
  await expect(personPage).toHaveURL(/\/th\/login\?callbackURL=%2Fth%2Fask$/);
  await signInByEmailLink(personPage, email);
  await clearQuestionLimits();
  await personPage.goto("/th/ask");
  await expect(personPage.getByTestId("ask-account")).toContainText(email);
  await personPage.getByLabel("หัวข้อคำถาม").fill(title);
  await personPage.getByLabel("รายละเอียด").fill("ต้องยื่นคำร้องที่ไหนครับ\nขอบคุณครับ");
  await personPage.getByRole("button", { name: "ส่งคำถาม" }).click();
  await personPage.waitForURL(ACCOUNT_QUESTION);
  const id = ACCOUNT_QUESTION.exec(new URL(personPage.url()).pathname)![1];
  await expect(personPage.getByTestId("qtrack-status-chip")).toHaveText("เจ้าหน้าที่ได้รับแล้ว");
  // The received email links to the account page, not to a signed link.
  const received = await waitForMail(email, /https?:\/\/\S+\/(?:th|en)\/(?:account\/)?questions\/[0-9a-f-]{36}\S*/);
  expect(new URL(received).pathname).toBe(`/th/account/questions/${id}`);

  // The desk: assign, send for review, return with a note, correct, approve.
  await signIn(page, E2E_SUPERVISOR, `/admin/questions/${id}`);
  await assignToStaff(page);
  const staff = await staffContext(browser, E2E_STAFF);
  await staff.page.goto(`/admin/questions/${id}`);
  const first = `ยื่นคำร้องที่สำนักทะเบียน ${stamp}`;
  await sendForReview(staff.page, first);

  // While the answer waits for review, the account page shows none.
  await clearQuestionLimits();
  await personPage.goto(`/th/account/questions/${id}`);
  await expect(personPage.getByTestId("qtrack-status-chip")).toBeVisible();
  await expect(personPage.getByTestId("qtrack-answer-body")).toHaveCount(0);
  await expect(personPage.getByText(first)).toHaveCount(0);

  await page.reload();
  const note = `กรุณาระบุชั้นด้วย ${stamp}`;
  await returnWithNote(page, note);
  await staff.page.reload();
  await expect(staff.page.getByTestId("desk-review-note")).toContainText(note);
  const correction = ` ชั้น 1 อาคารเรียนรวม ${stamp}`;
  await sendForReview(staff.page, correction);
  await staff.context.close();
  await page.reload();
  await approve(page);
  await expect(deskStatus(page)).toHaveText("ตอบแล้ว");

  // The person: the card on the account page, the list, the corrected answer.
  await clearQuestionLimits();
  await personPage.goto("/th/account");
  await expect(personPage.getByRole("heading", { name: "คำถามของฉัน" })).toBeVisible();
  await personPage.getByTestId("account-questions").click();
  await expect(personPage).toHaveURL(/\/th\/account\/questions$/);
  const row = personPage.getByTestId("myq-list").getByRole("row").filter({ hasText: title });
  await expect(row).toContainText("ตอบแล้ว");
  await row.getByRole("link", { name: title }).click();
  await expect(personPage).toHaveURL(new RegExp(`/th/account/questions/${id}$`));
  await expect(personPage.getByTestId("qtrack-status-chip")).toHaveText("ตอบแล้ว");
  await expect(personPage.getByTestId("qtrack-answer-body")).toContainText(first);
  await expect(personPage.getByTestId("qtrack-answer-body")).toContainText(correction.trim());
  await person.close();
});

test("an older question is claimed: asked signed out, listed once the address signs in, confirmed by its owner", async ({ page, browser }) => {
  await setMode(browser, "OPEN", false);
  const stamp = Date.now();
  const email = `e2e-user-claim-${stamp}@example.com`;
  const title = `ขอสำเนาใบแสดงผลการเรียน ${stamp}`;

  // Signed out, a visitor asks and never confirms.
  await clearQuestionLimits();
  const visitor = await browser.newContext();
  await askWithoutConfirming(await visitor.newPage(), { title, email });
  await visitor.close();

  // The same address signs in: opening the list binds the question to the account, still waiting for confirmation.
  await clearQuestionLimits();
  await signInByEmailLink(page, email);
  await page.goto("/th/account/questions");
  const row = page.getByTestId("myq-list").getByRole("row").filter({ hasText: title });
  await expect(row).toContainText("รอยืนยันอีเมล");
  const href = await row.getByRole("link", { name: title }).getAttribute("href");
  const id = ACCOUNT_QUESTION.exec(href!)![1];

  // A claim does not confirm: the question page still waits for the owner's press.
  await row.getByRole("link", { name: title }).click();
  await expect(page).toHaveURL(new RegExp(`/th/account/questions/${id}$`));
  await expect(page.getByTestId("qtrack-status-chip")).toHaveText("รอยืนยันอีเมล");
  await page.getByTestId("verify-question").click();
  await expect(page.getByTestId("qtrack-status-chip")).toHaveText("เจ้าหน้าที่ได้รับแล้ว");
  await expect(page.getByTestId("verify-question")).toHaveCount(0);
  // Confirmed by its owner: now the desk hears of it.
  const deskLink = await waitForDeskLink(E2E_SUPERVISOR.email, id);
  expect(new URL(deskLink).pathname).toBe(`/admin/questions/${id}`);

  // Another account: the same 404 as a question that does not exist.
  const other = await newPerson(browser, `e2e-user-other-${stamp}@example.com`);
  const response = await other.page.goto(`/th/account/questions/${id}`);
  expect(response?.status()).toBe(404);
  await expect(other.page.getByTestId("qtrack")).toHaveCount(0);
  await expect(other.page.getByText(title)).toHaveCount(0);
  await other.context.close();
});
