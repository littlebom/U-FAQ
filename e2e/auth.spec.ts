import { expect, test } from "@playwright/test";
import { waitForMagicLink } from "./mailpit";

test("a visitor signs in with an email link, sees the account page and deletes the account", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;

  await page.goto("/th/login");
  // The email-link form is the card's second tab; the password tab has its own "อีเมล" field.
  await page.getByRole("tab", { name: "ลิงก์ทางอีเมล" }).click();
  const emailLinkForm = page.locator("form").filter({ has: page.getByRole("button", { name: "ส่งลิงก์เข้าสู่ระบบ" }) });
  await emailLinkForm.getByLabel("อีเมล").fill(email);
  await emailLinkForm.getByRole("button", { name: "ส่งลิงก์เข้าสู่ระบบ" }).click();
  await expect(page.getByTestId("magic-link-sent")).toBeVisible();
  // A switch to the password tab and back keeps the confirmation.
  await page.getByRole("tab", { name: "รหัสผ่าน" }).click();
  await expect(page.getByTestId("magic-link-sent")).toBeHidden();
  await page.getByRole("tab", { name: "ลิงก์ทางอีเมล" }).click();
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
  await expect(page.getByRole("tab", { name: "Password", selected: true })).toBeVisible();
  await page.getByRole("tab", { name: "Email link" }).click();
  await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible();
});

test("a failed link opens the email-link tab; the page keeps the return path across languages and drops ?error= on a new attempt", async ({
  page,
}) => {
  await page.goto("/th/login?error=invalid_token&callbackURL=%2Fth%2Faccount");
  await expect(page.getByText("ลิงก์นี้ใช้ไปแล้วหรือหมดอายุ กรุณาขอลิงก์ใหม่")).toBeVisible();
  await expect(page.getByRole("tab", { name: "ลิงก์ทางอีเมล" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("button", { name: "ส่งลิงก์เข้าสู่ระบบ" })).toBeVisible();

  await page.getByRole("button", { name: "English" }).click();
  await expect(page).toHaveURL(/\/en\/login\?error=invalid_token&callbackURL=%2Fen%2Faccount$/);
  // By its text: Next's route announcer is a role="alert" too.
  const linkError = page.getByText("This link was already used or has expired. Please ask for a new one.");
  await expect(linkError).toBeVisible();
  // The person can ask for a new link right away.
  await expect(page.getByRole("tab", { name: "Email link" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible();
  const passwordForm = page.getByTestId("password-login");
  await expect(passwordForm).toBeHidden();

  // A switch of tab is a new attempt: the old message goes, and so does ?error= in the address.
  await page.getByRole("tab", { name: "Password" }).click();
  await expect(linkError).toHaveCount(0);
  await expect(page).toHaveURL(/\/en\/login\?callbackURL=%2Fen%2Faccount$/);
  await passwordForm.getByLabel("Email").fill("nobody@example.com");
  await passwordForm.getByLabel("Password").fill("not-the-password-123");
  await passwordForm.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(passwordForm.getByText("Wrong email or password.")).toBeVisible();
  await expect(page).toHaveURL(/\/en\/login\?callbackURL=%2Fen%2Faccount$/);
});

test("the login card opens on the password tab; the arrows switch tabs and what was typed stays", async ({ page }) => {
  await page.goto("/th/login");

  const passwordTab = page.getByRole("tab", { name: "รหัสผ่าน" });
  const linkTab = page.getByRole("tab", { name: "ลิงก์ทางอีเมล" });
  const passwordForm = page.getByTestId("password-login");
  const linkButton = page.getByRole("button", { name: "ส่งลิงก์เข้าสู่ระบบ" });
  await expect(page.getByRole("tablist", { name: "วิธีเข้าสู่ระบบ" })).toBeVisible();
  await expect(passwordTab).toHaveAttribute("aria-selected", "true");
  await expect(passwordForm).toBeVisible();
  await expect(linkButton).toBeHidden();

  // The email typed in the password tab is not copied to the other tab, and is still there on the way back.
  await passwordForm.getByLabel("อีเมล").fill("typed-before-switch@example.com");
  await passwordTab.focus();
  await page.keyboard.press("ArrowRight");
  await expect(linkTab).toBeFocused();
  await expect(linkTab).toHaveAttribute("aria-selected", "true");
  await expect(linkButton).toBeVisible();
  await expect(passwordForm).toBeHidden();
  await expect(page.locator("form").filter({ has: linkButton }).getByLabel("อีเมล")).toHaveValue("");

  await page.keyboard.press("Home");
  await expect(passwordTab).toBeFocused();
  await expect(passwordTab).toHaveAttribute("aria-selected", "true");
  await expect(passwordForm.getByLabel("อีเมล")).toHaveValue("typed-before-switch@example.com");
  await page.keyboard.press("End");
  await expect(linkTab).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(passwordTab).toHaveAttribute("aria-selected", "true");

  await passwordForm.getByLabel("รหัสผ่าน").fill("not-the-password-123");
  await passwordForm.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
  await expect(passwordForm.getByText("อีเมลหรือรหัสผ่านไม่ถูกต้อง")).toBeVisible();
  await expect(page).toHaveURL(/\/th\/login$/);
});
