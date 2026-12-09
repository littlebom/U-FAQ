import type { Page } from "@playwright/test";

/** The ADMIN account of the E2E run. It exists only in the throwaway ufaq_test database (global-setup creates it). */
export const E2E_ADMIN = {
  email: "e2e-admin@example.com",
  password: "e2e-only-password-0123456789",
  name: "E2E Admin",
};

/** Signs in through the password form of the login page and lands on `callback`. */
export async function signInAsAdmin(page: Page, callback = "/admin"): Promise<void> {
  await page.goto(`/th/login?callbackURL=${encodeURIComponent(callback)}`);
  const form = page.getByTestId("password-login");
  await form.locator("summary").click();
  await form.getByLabel("อีเมล").fill(E2E_ADMIN.email);
  await form.getByLabel("รหัสผ่าน").fill(E2E_ADMIN.password);
  await form.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
  await page.waitForURL((url) => url.pathname === callback);
}
