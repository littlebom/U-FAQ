import { expect, test, type Page } from "@playwright/test";
import { adminApi, signInAsAdmin } from "./staff";

const USERS_API = "/api/v1/admin/users";

/**
 * Leaves the account as closed STAFF whatever the test reached, so a failed run never leaves an extra active ADMIN in
 * the E2E database (it keeps its rows between runs). Does nothing when the account was never made.
 */
async function retire(page: Page, email: string): Promise<void> {
  const response = await page.request.get(`${USERS_API}?role=all&q=${encodeURIComponent(email)}`);
  if (!response.ok()) return;
  const { data } = (await response.json()) as { data: { users: Array<{ id: string; email: string }> } };
  const user = data.users.find((candidate) => candidate.email === email);
  if (user) await adminApi(page, "patch", `${USERS_API}/${user.id}`, { role: "STAFF", isActive: false });
}

test("an admin adds a staff member, changes the role, and closes and reopens the account", async ({ page }) => {
  const email = `e2e-staff-${Date.now()}@example.com`;
  const row = page.getByTestId(`user-row-${email}`);
  const accept = () => page.once("dialog", (dialog) => void dialog.accept());

  await signInAsAdmin(page, "/admin/users");
  try {
    await expect(page.getByRole("heading", { level: 1, name: "ผู้ใช้" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "เมนูหลังบ้าน" }).getByRole("link", { name: "ผู้ใช้" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    // A new address gets a row before the person has ever signed in.
    await page.getByLabel("อีเมล", { exact: true }).fill(email);
    await page.getByLabel("ชื่อที่แสดง (ไม่บังคับ)").fill("E2E Staff");
    await page.getByLabel("บทบาท", { exact: true }).selectOption("STAFF");
    await page.getByRole("button", { name: "เพิ่มเจ้าหน้าที่", exact: true }).click();
    await expect(page.getByTestId("users-notice")).toHaveText(`เพิ่ม ${email} แล้ว`);

    // Earlier runs left closed e2e rows behind, and the list shows 200 at most: search for the new one before reading it.
    await page.getByLabel("คำค้น").fill(email);
    await page.getByRole("button", { name: "ค้นหา", exact: true }).click();
    await expect(page.locator('[data-testid^="user-row-"]')).toHaveCount(1);
    await expect(row).toContainText("E2E Staff");
    await expect(row).toContainText("ยังไม่ได้เชื่อม Microsoft 365");
    await expect(row.getByText("ใช้งาน", { exact: true })).toBeVisible();

    // The same address again is refused.
    await page.getByLabel("อีเมล", { exact: true }).fill(email);
    await page.getByRole("button", { name: "เพิ่มเจ้าหน้าที่", exact: true }).click();
    await expect(page.getByTestId("users-problem")).toHaveText("อีเมลนี้เป็นเจ้าหน้าที่อยู่แล้ว");

    accept();
    await row.getByLabel(`บทบาทของ ${email}`).selectOption("ADMIN");
    await expect(row.getByLabel(`บทบาทของ ${email}`)).toHaveValue("ADMIN");

    accept();
    await row.getByRole("button", { name: `ปิดบัญชี ${email}` }).click();
    await expect(row.getByText("ปิดการใช้งาน", { exact: true })).toBeVisible();

    await row.getByRole("button", { name: `เปิดบัญชี ${email}` }).click();
    await expect(row.getByText("ใช้งาน", { exact: true })).toBeVisible();
  } finally {
    await retire(page, email);
  }
});
