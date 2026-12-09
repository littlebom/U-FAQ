import { expect, test } from "@playwright/test";
import { signInAsAdmin } from "./staff";

test("an anonymous visitor of an admin page is sent to the login page and back", async ({ page }) => {
  await page.goto("/admin/categories");
  await expect(page).toHaveURL(/\/th\/login\?callbackURL=%2Fadmin%2Fcategories/);
});

test("staff add, rename, hide and delete a category", async ({ page }) => {
  const stamp = Date.now();
  const slug = `e2e-cat-${stamp}`;
  const row = page.getByTestId(`category-row-${slug}`);

  await signInAsAdmin(page, "/admin/categories");
  await expect(page.getByRole("heading", { level: 1, name: "หมวดหมู่" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "เมนูหลังบ้าน" }).getByRole("link", { name: "หมวดหมู่" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  await page.getByLabel("ชื่อ (ไทย)").fill(`หมวดทดสอบ ${stamp}`);
  await page.getByLabel("ชื่อ (อังกฤษ)").fill(`E2E Cat ${stamp}`);
  await expect(page.getByLabel("Slug")).toHaveValue(slug);
  await page.getByRole("button", { name: "เพิ่มหมวดหมู่", exact: true }).click();
  await expect(row).toContainText(`หมวดทดสอบ ${stamp}`);
  await expect(row).toContainText(`E2E Cat ${stamp}`);
  await expect(row.getByText("แสดง", { exact: true })).toBeVisible();

  await row.getByRole("button", { name: `แก้ไข หมวดทดสอบ ${stamp}` }).click();
  await expect(page.getByLabel("Slug")).toBeDisabled();
  await page.getByLabel("ชื่อ (ไทย)").fill(`หมวดแก้แล้ว ${stamp}`);
  await page.getByRole("button", { name: "บันทึก", exact: true }).click();
  await expect(row).toContainText(`หมวดแก้แล้ว ${stamp}`);

  await row.getByRole("button", { name: `ซ่อน หมวดแก้แล้ว ${stamp}` }).click();
  await expect(row.getByRole("button", { name: `แสดง หมวดแก้แล้ว ${stamp}` })).toBeVisible();

  page.once("dialog", (dialog) => void dialog.accept());
  await row.getByRole("button", { name: `ลบ หมวดแก้แล้ว ${stamp}` }).click();
  await expect(row).toHaveCount(0);
});

test("staff write an article in two languages, publish it, edit it and take it back to draft", async ({ page }) => {
  const stamp = Date.now();
  const th = page.getByTestId("panel-th");
  const en = page.getByTestId("panel-en");

  await signInAsAdmin(page, "/admin/articles/new");
  await expect(page.getByRole("heading", { level: 1, name: "บทความใหม่" })).toBeVisible();

  // English cannot be published while Thai is a draft.
  await page.getByRole("tab", { name: "ภาษาอังกฤษ" }).click();
  await expect(en.getByLabel("สถานะ").locator("option[value=PUBLISHED]")).toBeDisabled();

  await page.getByRole("tab", { name: "ภาษาไทย" }).click();
  await th.getByLabel("ชื่อเรื่อง").fill(`บทความทดสอบ ${stamp}`);
  await th.getByRole("textbox", { name: "เนื้อหา (ภาษาไทย)" }).click();
  await page.keyboard.type("เนื้อหาภาษาไทยของบทความทดสอบ");
  await th.getByLabel("สถานะ").selectOption("PUBLISHED");

  await page.getByRole("tab", { name: "ภาษาอังกฤษ" }).click();
  await en.getByLabel("ชื่อเรื่อง").fill(`E2E article ${stamp}`);
  await en.getByRole("textbox", { name: "เนื้อหา (ภาษาอังกฤษ)" }).click();
  await page.keyboard.type("English content of the test article");
  await en.getByLabel("สถานะ").selectOption("PUBLISHED");

  await page.getByRole("button", { name: "บันทึก", exact: true }).click();
  await page.waitForURL(/\/admin\/articles\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1, name: "แก้ไขบทความ" })).toBeVisible();

  // Each language has its own slug and a link to the Portal.
  await expect(page.getByTestId("slug-th")).toHaveText(new RegExp(`^บทความทดสอบ-${stamp}-[a-z0-9]+$`));
  const thaiSlug = await page.getByTestId("slug-th").textContent();
  await expect(page.getByTestId("public-link-th")).toHaveAttribute("href", `/th/a/${encodeURIComponent(thaiSlug!)}`);
  await page.getByRole("tab", { name: "ภาษาอังกฤษ" }).click();
  await expect(page.getByTestId("slug-en")).toHaveText(new RegExp(`^e2e-article-${stamp}-[a-z0-9]+$`));

  // A new title keeps the slug.
  await page.getByRole("tab", { name: "ภาษาไทย" }).click();
  await th.getByLabel("ชื่อเรื่อง").fill(`บทความแก้แล้ว ${stamp}`);
  await page.getByRole("button", { name: "บันทึก", exact: true }).click();
  await expect(page.getByTestId("article-saved")).toBeVisible();
  await expect(page.getByTestId("slug-th")).toHaveText(thaiSlug!);

  // The list shows it as published in both languages.
  const editUrl = page.url();
  await page.goto("/admin/articles?status=PUBLISHED");
  const row = page.getByRole("row").filter({ hasText: `บทความแก้แล้ว ${stamp}` });
  await expect(row).toContainText(`E2E article ${stamp}`);
  await expect(row.getByText("เผยแพร่", { exact: true })).toHaveCount(2);

  // Thai back to draft takes English with it.
  await page.goto(editUrl);
  await th.getByLabel("สถานะ").selectOption("DRAFT");
  await page.getByRole("tab", { name: "ภาษาอังกฤษ" }).click();
  await expect(en.getByLabel("สถานะ")).toHaveValue("DRAFT");
  await page.getByRole("button", { name: "บันทึก", exact: true }).click();
  await expect(page.getByTestId("article-saved")).toBeVisible();
  await expect(page.getByTestId("public-link-en")).toHaveCount(0);
});
