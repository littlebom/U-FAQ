import { expect, test, type APIResponse, type Browser, type Page } from "@playwright/test";
import { E2E_ENV } from "../playwright.config";
import { clearChatLimits } from "./questions-helpers";
import { adminApi, E2E_ADMIN, E2E_STAFF, E2E_SUPERVISOR, lowerStaffAccount, makeSupervisor, signIn, signInAsAdmin } from "./staff";

const CHAT_SETTINGS = "/api/v1/admin/settings/chat";
const MESSAGES = "/api/v1/public/chat/messages";
type ChatSettings = { chatEnabled: boolean; chatDailyLimit: number };
type Sent = { data: { conversationId: string; turn: { id: string; outcome: string } } };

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

/** The digits of `stamp` as the letters a to j: the fake embedding matches by trigram, digits included. */
const lettersOf = (stamp: number) => String(stamp).replace(/\d/g, (digit) => "abcdefghij"[Number(digit)]);

/** A number of the admin home as the card shows it (th-TH digits with thousands separators). */
const numberOf = (text: string | null) => Number((text ?? "").replace(/[^\d]/g, ""));

/** The answer of POST /api/v1/public/chat/messages, which must be a question the articles do not cover. */
async function unanswered(response: APIResponse): Promise<Sent["data"]> {
  expect(response.status()).toBe(201);
  const { data } = (await response.json()) as Sent;
  expect(data.turn.outcome).toBe("NO_ANSWER");
  return data;
}

test.describe.serial("the chatbot's admin side", () => {
  /** The chat settings before this file, put back at its end. */
  let chatBefore: ChatSettings | null = null;

  test.beforeAll(async ({ browser }) => {
    await clearChatLimits();
    await asAdmin(browser, async (page) => {
      const response = await page.request.get(CHAT_SETTINGS);
      if (!response.ok()) throw new Error(`GET ${CHAT_SETTINGS} answered ${response.status()}`);
      const { data } = (await response.json()) as { data: ChatSettings };
      chatBefore = { chatEnabled: data.chatEnabled, chatDailyLimit: data.chatDailyLimit };
      await adminApi(page, "put", CHAT_SETTINGS, { chatEnabled: true, chatDailyLimit: 2000 });
    });
  });

  test.afterAll(async ({ browser }) => {
    try {
      const restore = chatBefore ?? { chatEnabled: false, chatDailyLimit: 2000 };
      await asAdmin(browser, (page) => adminApi(page, "put", CHAT_SETTINGS, restore));
    } finally {
      await clearChatLimits();
    }
  });

  test("a supervisor reads an unanswered question, opens its conversation and starts a draft article from it; staff may not", async ({ page, browser }) => {
    test.setTimeout(150_000);
    // The stamp is spelled in letters: its digits would share the fake embedding's trigrams with articles of other specs.
    const question = `zzzz qqqq ${lettersOf(Date.now())}`;
    const ownedQuestion = `${question} wwww`;

    let asked: Sent["data"];
    let owned: Sent["data"];
    const adminContext = await browser.newContext();
    try {
      const admin = await adminContext.newPage();
      await signInAsAdmin(admin);
      await makeSupervisor(admin);
      await lowerStaffAccount(admin);
      // The admin home's unanswered number before: the chatbot is on, so the card shows even before any question.
      const noAnswer = admin.getByTestId("dash-chat-noAnswer");
      await expect(admin.getByTestId("dash-chat")).toBeVisible();
      const before = numberOf(await noAnswer.textContent());

      // A visitor who is not signed in asks something no article covers.
      const visitor = await browser.newContext();
      try {
        asked = await unanswered(await visitor.request.post(MESSAGES, { data: { locale: "th", message: question }, headers: { origin: E2E_ENV.APP_URL } }));
      } finally {
        await visitor.close();
      }
      // A signed-in person asks too: their conversation is tied to their account, which no staff screen names.
      owned = await unanswered(await admin.request.post(MESSAGES, { data: { locale: "th", message: ownedQuestion }, headers: { origin: E2E_ENV.APP_URL } }));

      // The admin home counts both, and the number opens the list it counts.
      await admin.reload();
      await expect(admin.getByTestId("dash-chat")).toBeVisible();
      expect(numberOf(await noAnswer.textContent())).toBe(before + 2);
      await noAnswer.click();
      await expect(admin).toHaveURL(/\/admin\/chat\?tab=unanswered&from=\d{4}-\d{2}-\d{2}$/);
      await expect(admin.getByTestId("achat-unanswered").getByRole("cell", { name: question, exact: true })).toBeVisible();
    } finally {
      await adminContext.close();
    }

    await signIn(page, E2E_SUPERVISOR, "/admin");
    await expect(page.getByTestId("dash-chat")).toBeVisible();
    await page.getByRole("link", { name: "Chatbot", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/chat/);
    const table = page.getByTestId("achat-unanswered");
    const row = table.getByRole("row").filter({ has: page.getByRole("cell", { name: question, exact: true }) });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("ไทย");

    await row.getByRole("link", { name: `เปิดบทสนทนาของคำถาม: ${question}`, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/chat/${asked.conversationId}$`));
    const main = page.getByRole("main");
    await expect(main).toContainText(question);
    await expect(main).toContainText("ตอบไม่ได้");
    await expect(main.locator("textarea, input, [contenteditable=true]")).toHaveCount(0); // read-only

    // The signed-in person's conversation: neither the page nor its API says whose it is.
    await page.goto(`/admin/chat/${owned.conversationId}`);
    await expect(main).toContainText(ownedQuestion);
    await expect(page.locator("body")).not.toContainText(E2E_ADMIN.email);
    await expect(page.locator("body")).not.toContainText(E2E_ADMIN.name);
    const api = await page.request.get(`/api/v1/admin/chat/conversations/${owned.conversationId}`);
    expect(api.status()).toBe(200);
    const body = await api.text();
    expect(body).toContain(ownedQuestion);
    expect(body).not.toContain(E2E_ADMIN.email);
    expect(body).not.toContain(E2E_ADMIN.name);
    expect(body).not.toMatch(/user_?id/i);

    await page.goto("/admin/chat?tab=unanswered");
    await page.getByRole("link", { name: `เขียนบทความจากคำถาม: ${question}`, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/articles/new\\?fromChat=${asked.turn.id}$`));
    await expect(page.getByTestId("article-seed-notice")).toContainText("chatbot ตอบไม่ได้");
    const th = page.getByTestId("panel-th");
    await expect(th.getByLabel("ชื่อเรื่อง")).toHaveValue(question);
    // The asker's words are saved as a draft first: the form does not offer to publish before that save.
    const status = th.getByLabel("สถานะ");
    await expect(status).toHaveValue("DRAFT");
    await expect(status.locator('option[value="PUBLISHED"]')).toBeDisabled();
    await th.getByRole("textbox", { name: "เนื้อหา (ภาษาไทย)" }).fill("ร่างคำตอบ");
    await page.getByRole("button", { name: "บันทึก", exact: true }).click();
    await page.waitForURL(/\/admin\/articles\/[0-9a-f-]{36}$/);
    // Saved: an ordinary draft, which the editor publishes the usual way.
    await expect(th.getByLabel("ชื่อเรื่อง")).toHaveValue(question);
    await expect(status).toHaveValue("DRAFT");
    await expect(status.locator("option:checked")).toHaveText("ร่าง");
    await expect(status.locator('option[value="PUBLISHED"]')).toBeEnabled();
    await expect(page.getByTestId("article-seed-notice")).toHaveCount(0);

    await page.goto("/admin/chat?tab=conversations&flag=noAnswer");
    await expect(page.getByTestId("achat-conversations").getByRole("link", { name: question, exact: true })).toBeVisible();
    await expect(page.getByTestId("achat-conversations").getByRole("link", { name: ownedQuestion, exact: true })).toBeVisible();

    // A page beyond the last goes to the last page that exists, with the tab and its filters kept.
    await page.goto("/admin/chat?tab=conversations&flag=noAnswer&page=99");
    await expect(page).toHaveURL((url) => url.pathname === "/admin/chat" && url.searchParams.get("tab") === "conversations" && url.searchParams.get("flag") === "noAnswer" && url.searchParams.get("page") !== "99");
    await expect(page.getByTestId("achat-conversations")).toBeVisible();
    const today = new Date(Date.now() + 7 * 60 * 60_000).toISOString().slice(0, 10); // the Bangkok day
    await page.goto(`/admin/chat?tab=unanswered&from=${today}&page=99`);
    await expect(page).toHaveURL((url) => url.pathname === "/admin/chat" && url.searchParams.get("tab") === "unanswered" && url.searchParams.get("from") === today && url.searchParams.get("page") !== "99");
    await expect(page.getByTestId("achat-unanswered").getByRole("cell", { name: question, exact: true })).toBeVisible();

    // A member of staff has no menu entry, no card and no page: not the list, a conversation, the draft or the API.
    const staffContext = await browser.newContext();
    try {
      const staff = await staffContext.newPage();
      await signIn(staff, E2E_STAFF, "/admin");
      await expect(staff.getByRole("heading", { level: 1 }).first()).toBeVisible();
      await expect(staff.getByRole("link", { name: "Chatbot", exact: true })).toHaveCount(0);
      await expect(staff.getByTestId("dash-chat")).toHaveCount(0);
      for (const path of ["/admin/chat", `/admin/chat/${asked.conversationId}`, `/admin/articles/new?fromChat=${asked.turn.id}`]) {
        const refused = await staff.goto(path);
        expect(refused?.status(), path).toBe(403);
        await expect(staff.getByTestId("admin-forbidden")).toBeVisible();
        await expect(staff.locator("body")).not.toContainText(question);
      }
      expect((await staff.request.get("/api/v1/admin/chat/conversations")).status()).toBe(403);
      expect((await staff.request.get("/api/v1/admin/chat/unanswered")).status()).toBe(403);
      expect((await staff.request.get(`/api/v1/admin/chat/conversations/${asked.conversationId}`)).status()).toBe(403);
    } finally {
      await staffContext.close();
    }
  });
});
