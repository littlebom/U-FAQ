import { expect, test, type Page } from "@playwright/test";
import { E2E_ENV } from "../playwright.config";
import { adminApi, signInAsAdmin } from "./staff";

const SETTINGS_API = "/api/v1/admin/settings";
const NOTHING = { siteName: { th: "", en: "" }, contactEmail: "", privacyPolicy: { th: "", en: "" } };

/** The E2E database keeps its rows between runs, and other specs read the site name: start from, and leave, no settings. */
const clearSettings = (page: Page) => adminApi(page, "put", SETTINGS_API, NOTHING);

test("an admin writes the contact email and the privacy policy, and the Portal shows them in both languages", async ({ page }) => {
  const stamp = Date.now();

  await signInAsAdmin(page, "/admin/settings");
  await clearSettings(page);
  try {
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "ตั้งค่า" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "เมนูหลังบ้าน" }).getByRole("link", { name: "ตั้งค่า" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    // With nothing saved, the policy page says so.
    const visitor = await page.context().newPage();
    await visitor.goto("/th/privacy");
    await expect(visitor.getByRole("heading", { level: 1, name: "นโยบายความเป็นส่วนตัว" })).toBeVisible();
    await expect(visitor.getByTestId("policy-empty")).toHaveText("ยังไม่มีนโยบายความเป็นส่วนตัวที่เผยแพร่");

    // English alone is refused.
    await page.getByRole("textbox", { name: "นโยบาย (ภาษาอังกฤษ)" }).click();
    await page.keyboard.type(`English policy ${stamp}`);
    await page.getByRole("button", { name: "บันทึก", exact: true }).click();
    await expect(page.getByTestId("settings-problem")).toHaveText("ต้องมีนโยบายฉบับภาษาไทยก่อนจึงบันทึกฉบับภาษาอังกฤษได้");

    // Thai, a contact email, and the English text typed above.
    await page.getByLabel("อีเมลติดต่อ").fill("help@example.com");
    await page.getByRole("textbox", { name: "นโยบาย (ภาษาไทย)" }).click();
    await page.keyboard.type(`นโยบายทดสอบ ${stamp}`);
    await page.getByRole("button", { name: "บันทึก", exact: true }).click();
    await expect(page.getByTestId("settings-saved")).toBeVisible();

    await visitor.goto("/th/privacy");
    await expect(visitor.getByTestId("policy-body")).toHaveText(`นโยบายทดสอบ ${stamp}`);
    await expect(visitor.getByTestId("policy-body")).toHaveAttribute("lang", "th");
    await expect(visitor.getByTestId("policy-notice")).toHaveCount(0);
    await expect(visitor.getByTestId("policy-contact").getByRole("link", { name: "help@example.com" })).toHaveAttribute(
      "href",
      "mailto:help@example.com",
    );

    await visitor.goto("/en/privacy");
    await expect(visitor.getByRole("heading", { level: 1, name: "Privacy policy" })).toBeVisible();
    await expect(visitor.getByTestId("policy-body")).toHaveText(`English policy ${stamp}`);

    // Without English, /en shows the Thai text and says so.
    await adminApi(page, "put", SETTINGS_API, {
      ...NOTHING,
      privacyPolicy: { th: `<p>นโยบายทดสอบ ${stamp}</p>`, en: "" },
    });
    await visitor.reload();
    await expect(visitor.getByTestId("policy-notice")).toBeVisible();
    await expect(visitor.getByTestId("policy-body")).toHaveText(`นโยบายทดสอบ ${stamp}`);
    await expect(visitor.getByTestId("policy-body")).toHaveAttribute("lang", "th");
  } finally {
    await clearSettings(page);
  }
});

test("the site name an admin sets shows across the Portal, and the closing strip links the policy and the contact", async ({ page }) => {
  const name = `ศูนย์ทดสอบ ${Date.now()}`;

  await signInAsAdmin(page, "/admin/settings");
  await clearSettings(page);
  try {
    await page.reload();
    await page.getByLabel("ชื่อเว็บไซต์ (ไทย)").fill(name);
    await page.getByLabel("อีเมลติดต่อ").fill("help@example.com");
    await page.getByRole("button", { name: "บันทึก", exact: true }).click();
    await expect(page.getByTestId("settings-saved")).toBeVisible();

    const visitor = await page.context().newPage();
    await visitor.goto("/th");
    await expect(visitor).toHaveTitle(name);
    await expect(visitor.getByTestId("brand-mark")).toContainText(name);

    // The home page gives the contact address in its help band; the other Portal pages give it in the strip.
    const help = visitor.getByTestId("portal-help");
    await expect(help).toContainText("help@example.com");
    await expect(help.getByRole("link", { name: "ติดต่อเจ้าหน้าที่" })).toHaveAttribute("href", "mailto:help@example.com");
    await visitor.goto("/th/privacy");
    const strip = visitor.getByTestId("portal-footer");
    await expect(strip.getByRole("link", { name: "help@example.com" })).toHaveAttribute("href", "mailto:help@example.com");
    await strip.getByRole("link", { name: "นโยบายความเป็นส่วนตัว" }).click();
    await expect(visitor).toHaveURL(/\/th\/privacy$/);
    await expect(visitor).toHaveTitle(`นโยบายความเป็นส่วนตัว | ${name}`);

    // English has no name of its own: it keeps the built-in one.
    await visitor.goto("/en");
    await expect(visitor).toHaveTitle("U-FAQ Help Center");
    await expect(visitor.getByRole("heading", { level: 1, name: "How can we help?" })).toBeVisible();
    await expect(visitor.getByTestId("portal-footer").getByRole("link", { name: "Privacy policy" })).toHaveAttribute("href", "/en/privacy");

    // The login card links the policy too (a visitor without a session; this context is signed in, so use a new one).
    const anonymous = await page.context().browser()!.newContext({ baseURL: E2E_ENV.APP_URL });
    try {
      const login = await anonymous.newPage();
      await login.goto("/th/login");
      await expect(login.getByTestId("brand-mark")).toContainText(name);
      await expect(login.getByRole("link", { name: "นโยบายความเป็นส่วนตัว" })).toHaveAttribute("href", "/th/privacy");
    } finally {
      await anonymous.close();
    }
  } finally {
    await clearSettings(page);
  }
});

const QUESTION_SETTINGS_API = "/api/v1/admin/settings/questions";
const QUESTIONS_CLOSED = { questionMode: "CLOSED", answerReview: false };

test("an admin opens the question system and turns answer review on, and the choice is kept", async ({ page }) => {
  await signInAsAdmin(page, "/admin/settings");
  await adminApi(page, "put", QUESTION_SETTINGS_API, QUESTIONS_CLOSED);
  try {
    await page.reload();
    const card = page.getByTestId("question-settings");
    await expect(card.getByRole("heading", { level: 2, name: "ระบบคำถาม" })).toBeVisible();
    await expect(card.getByRole("radio", { name: /^ปิดรับ/ })).toBeChecked();
    await expect(card.getByRole("radio", { name: /^ส่งทันที/ })).toBeChecked();

    await card.getByRole("radio", { name: /^เปิดรับทั่วไป/ }).check();
    await card.getByRole("radio", { name: /^หัวหน้างานตรวจก่อนส่ง/ }).check();
    await card.getByRole("button", { name: "บันทึกการตั้งค่าคำถาม" }).click();
    await expect(page.getByTestId("question-settings-saved")).toHaveText("บันทึกแล้ว");

    await page.reload();
    await expect(card.getByRole("radio", { name: /^เปิดรับทั่วไป/ })).toBeChecked();
    await expect(card.getByRole("radio", { name: /^หัวหน้างานตรวจก่อนส่ง/ })).toBeChecked();
  } finally {
    // Other specs, and later plans, expect a closed question system unless they open it themselves.
    await adminApi(page, "put", QUESTION_SETTINGS_API, QUESTIONS_CLOSED);
  }
});
