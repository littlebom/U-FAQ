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
