import { expect, test } from "@playwright/test";
import { waitForMagicLink } from "./mailpit";

test("a visitor signs in with an email link, sees the account page and deletes the account", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;

  await page.goto("/th/login");
  // The login page has two "อีเมล" fields (email link, and the password form inside <details>): use the email-link form's.
  const emailLinkForm = page.locator("form").filter({ has: page.getByRole("button", { name: "ส่งลิงก์เข้าสู่ระบบ" }) });
  await emailLinkForm.getByLabel("อีเมล").fill(email);
  await emailLinkForm.getByRole("button", { name: "ส่งลิงก์เข้าสู่ระบบ" }).click();
  await expect(page.getByTestId("magic-link-sent")).toBeVisible();

  await page.goto(await waitForMagicLink(email));
  await expect(page).toHaveURL(/\/th\/account$/);
  await expect(page.getByTestId("account-email")).toHaveText(email);

  // A signed-in USER is not staff: the admin area shows the "no access" view instead of redirecting.
  const adminResponse = await page.goto("/admin");
  expect(adminResponse?.status()).toBe(403);
  await expect(page.getByTestId("admin-forbidden")).toBeVisible();
  // The frame (top bar, side menu) is for staff: this person gets the message alone.
  await expect(page.getByTestId("admin-frame")).toHaveCount(0);
  await page.goto("/th/account");
  await expect(page.getByTestId("account-email")).toHaveText(email);

  await page.getByRole("button", { name: "ลบบัญชี", exact: true }).click();
  await page.getByLabel("ฉันเข้าใจว่าการลบบัญชีย้อนกลับไม่ได้").check();
  await page.getByRole("button", { name: "ยืนยันการลบบัญชี" }).click();
  await expect(page).toHaveURL(/\/th$/);

  await page.goto("/th/account");
  await expect(page).toHaveURL(/\/th\/login/);
});

test("the admin area sends an anonymous visitor to the login page", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/th\/login\?callbackURL=%2Fadmin/);
});

test("the language switch moves to the same page in English", async ({ page }) => {
  await page.goto("/th/login");
  // The switch shows the short code of the other language; its accessible name is the full name.
  await expect(page.getByTestId("language-switch")).toHaveText("EN");
  await page.getByRole("button", { name: "English" }).click();
  await expect(page).toHaveURL(/\/en\/login$/);
  await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible();
});

test("the login page keeps the return path across languages and drops ?error= on a retry", async ({ page }) => {
  await page.goto("/th/login?error=invalid_token&callbackURL=%2Fth%2Faccount");
  await expect(page.getByText("ลิงก์นี้ใช้ไปแล้วหรือหมดอายุ กรุณาขอลิงก์ใหม่")).toBeVisible();

  await page.getByRole("button", { name: "English" }).click();
  await expect(page).toHaveURL(/\/en\/login\?error=invalid_token&callbackURL=%2Fen%2Faccount$/);

  const passwordForm = page.getByTestId("password-login");
  await passwordForm.locator("summary").click();
  await passwordForm.getByLabel("Email").fill("nobody@example.com");
  await passwordForm.getByLabel("Password").fill("not-the-password-123");
  await passwordForm.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(passwordForm.getByText("Wrong email or password.")).toBeVisible();
  await expect(page).toHaveURL(/\/en\/login\?callbackURL=%2Fen%2Faccount$/);
});
