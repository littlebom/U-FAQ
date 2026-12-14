import type { Page } from "@playwright/test";
import { E2E_ENV } from "../playwright.config";

/** The ADMIN account of the E2E run. It exists only in the throwaway ufaq_test database (global-setup creates it). */
export const E2E_ADMIN = {
  email: "e2e-admin@example.com",
  password: "e2e-only-password-0123456789",
  name: "E2E Admin",
};

/**
 * The STAFF account of the E2E run. Staff normally sign in with Microsoft 365, which a test cannot do, so global-setup
 * makes this account with `admin:create` (the one script that sets a password): it starts every run as an ADMIN, and
 * a test that needs a STAFF member calls lowerStaffAccount() first.
 */
export const E2E_STAFF = {
  email: "e2e-staff@example.com",
  password: "e2e-only-password-9876543210",
  name: "E2E Staff",
};

/**
 * The SUPERVISOR account of the E2E run, created like E2E_STAFF (as an ADMIN) and made a SUPERVISOR by makeSupervisor().
 * Once an active SUPERVISOR exists, desk emails go to supervisors and no longer to admins.
 */
export const E2E_SUPERVISOR = {
  email: "e2e-supervisor@example.com",
  password: "e2e-only-password-5647382910",
  name: "E2E Supervisor",
};

/** Signs in through the password form of the login page and lands on `callback`. */
export async function signIn(page: Page, account: { email: string; password: string }, callback = "/admin"): Promise<void> {
  await page.goto(`/th/login?callbackURL=${encodeURIComponent(callback)}`);
  const form = page.getByTestId("password-login");
  await form.locator("summary").click();
  await form.getByLabel("อีเมล").fill(account.email);
  await form.getByLabel("รหัสผ่าน").fill(account.password);
  await form.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
  await page.waitForURL((url) => url.pathname === callback);
}

export async function signInAsAdmin(page: Page, callback = "/admin"): Promise<void> {
  await signIn(page, E2E_ADMIN, callback);
}

/**
 * Calls the admin API with the signed-in page's session, to prepare data for a test without clicking through forms.
 * The Origin header is what the API's same-origin check looks at; a browser adds it by itself, this client does not.
 */
export async function adminApi<T>(page: Page, method: "post" | "patch" | "put", path: string, data?: unknown): Promise<T> {
  const response = await page.request[method](path, { data, headers: { origin: E2E_ENV.APP_URL } });
  if (!response.ok()) throw new Error(`${method} ${path} answered ${response.status()}: ${await response.text()}`);
  return ((await response.json()) as { data: T }).data;
}

/** Sets the role of one E2E account and makes it active. `adminPage` is signed in as E2E_ADMIN. Safe to call again. */
async function setE2eRole(adminPage: Page, email: string, role: "STAFF" | "SUPERVISOR"): Promise<void> {
  const response = await adminPage.request.get(`/api/v1/admin/users?role=all&q=${encodeURIComponent(email)}`);
  if (!response.ok()) throw new Error(`the user list answered ${response.status()}`);
  const { data } = (await response.json()) as { data: { users: Array<{ id: string; email: string }> } };
  const user = data.users.find((candidate) => candidate.email === email);
  if (!user) throw new Error("an E2E account is missing: e2e/global-setup.ts creates it");
  await adminApi(adminPage, "patch", `/api/v1/admin/users/${user.id}`, { role, isActive: true });
}

/** Makes E2E_STAFF an active STAFF member. `adminPage` is signed in as E2E_ADMIN. Safe to call again. */
export const lowerStaffAccount = (adminPage: Page): Promise<void> => setE2eRole(adminPage, E2E_STAFF.email, "STAFF");

/** Makes E2E_SUPERVISOR an active SUPERVISOR. `adminPage` is signed in as E2E_ADMIN. Safe to call again. */
export const makeSupervisor = (adminPage: Page): Promise<void> => setE2eRole(adminPage, E2E_SUPERVISOR.email, "SUPERVISOR");
