import { expect, test } from "@playwright/test";
import { signInAsAdmin } from "./staff";

// The theme button starts from the operating system's theme: fix it, so the first press always goes to dark.
test.use({ colorScheme: "light" });

const PAGES: Array<[path: string, section: string]> = [
  ["/admin", "ภาพรวม"],
  ["/admin/articles", "บทความ"],
  ["/admin/articles/new", "บทความ"],
  ["/admin/categories", "หมวดหมู่"],
  ["/admin/users", "ผู้ใช้"],
  ["/admin/settings", "ตั้งค่า"],
];

test("every admin page sits in the frame, with its section marked in the side menu", async ({ page }) => {
  await signInAsAdmin(page);
  const nav = page.getByTestId("admin-sidebar").getByRole("navigation", { name: "เมนูหลังบ้าน" });

  for (const [path, section] of PAGES) {
    await page.goto(path);
    await expect(page.getByTestId("admin-navbar"), path).toBeVisible();
    await expect(nav.getByRole("link", { name: section }), path).toHaveAttribute("aria-current", "page");
    await expect(nav.locator('[aria-current="page"]'), path).toHaveCount(1);
    await expect(page.getByRole("main"), path).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1 }), path).toHaveCount(1);
    await expect(page.locator("footer"), path).toHaveCount(0);
  }

  // The top bar: who is signed in, and no page links.
  const bar = page.getByTestId("admin-navbar");
  await expect(bar.getByTestId("admin-user")).toContainText("E2E Admin");
  await expect(bar.getByTestId("admin-role")).toHaveText("ADMIN");
  await expect(bar.getByRole("link", { name: "บทความ" })).toHaveCount(0);

  // The menu moves between pages and links to the Portal in the language of the admin area.
  await expect(nav.getByRole("link", { name: "ดูหน้าเว็บไซต์" })).toHaveAttribute("href", "/th");
  await nav.getByRole("link", { name: "หมวดหมู่" }).click();
  await expect(page).toHaveURL(/\/admin\/categories$/);
  await expect(page.getByRole("heading", { level: 1, name: "หมวดหมู่" })).toBeVisible();

  // The top bar scrolls away with the page.
  await page.goto("/admin/articles");
  await expect(bar).toBeInViewport();
  await page.evaluate(() => {
    document.body.style.minHeight = "3000px"; // scrolls even when the list is short
    window.scrollTo(0, 400);
  });
  await expect(bar).not.toBeInViewport();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(bar).toBeInViewport();

  // Signing out and the account page sit in the avatar menu, not on the bar itself.
  await expect(bar.getByRole("button", { name: "ออกจากระบบ" })).toBeHidden();
  const userButton = bar.getByTestId("admin-user-menu-button");
  const userMenu = bar.getByTestId("admin-user-menu");
  await expect(userButton).toHaveAttribute("aria-expanded", "false");
  await userButton.click();
  await expect(userButton).toHaveAttribute("aria-expanded", "true");
  await expect(userMenu.getByRole("link", { name: "ตั้งค่าบัญชี" })).toHaveAttribute("href", "/th/account");
  await page.keyboard.press("Escape");
  await expect(userMenu).toBeHidden();
  await expect(userButton).toBeFocused();
  await userButton.click();
  await page.getByRole("heading", { level: 1 }).click();
  await expect(userMenu).toBeHidden();
  await userButton.click();
  await userMenu.getByRole("button", { name: "ออกจากระบบ" }).click();
  await expect(page).toHaveURL(/\/th$/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/th\/login\?callbackURL=%2Fadmin/);
});

test("the theme button switches to the dark palette and the choice survives a reload", async ({ page }) => {
  await signInAsAdmin(page);
  const html = page.locator("html");
  await expect(html).not.toHaveClass(/dark/);

  await page.getByRole("button", { name: "เปลี่ยนเป็นโหมดมืด" }).click();
  await expect(html).toHaveClass(/dark/);
  await expect(html).toHaveAttribute("data-theme", "dark");

  await page.reload();
  await expect(html).toHaveClass(/dark/);
  await page.getByRole("button", { name: "เปลี่ยนเป็นโหมดสว่าง" }).click();
  await expect(html).not.toHaveClass(/dark/);
});

test("the language button turns the frame to English and back", async ({ page }) => {
  await signInAsAdmin(page);
  // The button shows the short code of the other language; its accessible name is the full name.
  await expect(page.getByTestId("admin-navbar").getByTestId("language-switch")).toHaveText("EN");
  await page.getByTestId("admin-navbar").getByRole("button", { name: "English" }).click();
  const nav = page.getByTestId("admin-sidebar").getByRole("navigation", { name: "Admin sections" });
  await expect(nav.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  await page.getByTestId("admin-user-menu-button").click();
  await expect(page.getByTestId("admin-user-menu").getByRole("link", { name: "Account settings" })).toBeVisible();
  await expect(page.getByTestId("admin-user-menu").getByRole("button", { name: "Sign out" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("admin-navbar").getByTestId("language-switch")).toHaveText("TH");
  await page.getByTestId("admin-navbar").getByRole("button", { name: "ไทย" }).click();
  await expect(page.getByTestId("admin-sidebar").getByRole("navigation", { name: "เมนูหลังบ้าน" })).toBeVisible();
});

test("on a phone the menu opens as a dialog, takes the focus, closes with Escape and after a choice", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAsAdmin(page);

  const button = page.getByTestId("admin-menu-button");
  const dialog = page.getByRole("dialog", { name: "เมนู" });
  await expect(page.getByTestId("admin-sidebar")).toBeHidden();
  await expect(page.getByTestId("admin-navbar").getByRole("button", { name: "ออกจากระบบ" })).toBeHidden();
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await expect(dialog).toBeHidden();

  // Opening moves the focus to the close button; Escape closes and gives the focus back.
  await button.click();
  await expect(dialog).toBeVisible();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expect(dialog.getByRole("button", { name: "ปิดเมนู" })).toBeFocused();
  await expect(dialog.getByRole("navigation", { name: "เมนูหลังบ้าน" }).getByRole("link", { name: "ภาพรวม" })).toHaveAttribute("aria-current", "page");
  await expect(dialog.getByTestId("admin-role")).toHaveText("ADMIN");
  await expect(dialog.getByRole("link", { name: "ตั้งค่าบัญชี" })).toHaveAttribute("href", "/th/account");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await expect(button).toBeFocused();

  // The close button closes it too.
  await button.click();
  await dialog.getByRole("button", { name: "ปิดเมนู" }).click();
  await expect(dialog).toBeHidden();

  // Choosing a page goes there and closes the menu.
  await button.click();
  await dialog.getByRole("link", { name: "หมวดหมู่" }).click();
  await expect(page).toHaveURL(/\/admin\/categories$/);
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { level: 1, name: "หมวดหมู่" })).toBeVisible();

  // Signing out is in the menu on a phone.
  await button.click();
  await dialog.getByRole("button", { name: "ออกจากระบบ" }).click();
  await expect(page).toHaveURL(/\/th$/);
});
