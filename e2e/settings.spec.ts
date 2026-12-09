import { expect, test, type Page } from "@playwright/test";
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
