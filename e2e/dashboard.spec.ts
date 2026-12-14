import { expect, test } from "@playwright/test";
import { E2E_ENV } from "../playwright.config";
import { adminApi, E2E_ADMIN, E2E_STAFF, lowerStaffAccount, signIn, signInAsAdmin } from "./staff";

type Saved = { id: string };

const KPIS = ["articles", "published", "drafts", "aiDrafts", "categories", "views"];

test("an admin sees the overview: figures, what needs action, the index, recent edits, AI usage and users", async ({ page }) => {
  test.setTimeout(120_000);
  const stamp = Date.now();
  const title = `ภาพรวม ${stamp}`;

  await signInAsAdmin(page);
  const category = await adminApi<Saved>(page, "post", "/api/v1/admin/categories", { slug: `e2e-dash-${stamp}`, th: { name: `หมวดภาพรวม ${stamp}` } });
  const article = await adminApi<Saved>(page, "post", "/api/v1/admin/articles", {
    categoryId: category.id,
    th: { title, content: `<p>เนื้อหาสำหรับหน้าภาพรวม ${stamp}</p>`, status: "PUBLISHED" },
  });

  await page.goto("/admin");
  await expect(page.getByRole("heading", { level: 1, name: `สวัสดี ${E2E_ADMIN.name}` })).toBeVisible();
  // A Thai date with the Buddhist year: 2569 for 2026.
  await expect(page.getByTestId("dash-date")).toHaveText(/^วัน\S+ที่ \d{1,2} \S+ 25\d\d$/);
  // The Thai-only article just published needs an English version, so the summary counts at least one item.
  await expect(page.getByTestId("dash-summary")).toHaveText(/^วันนี้มี [\d,]+ รายการที่ต้องดำเนินการ/);
  for (const kpi of KPIS) await expect(page.getByTestId(`dash-kpi-${kpi}-value`), kpi).toHaveText(/^[\d,.]+( ล้าน)?$/);
  await expect(page.getByRole("link", { name: "เขียนบทความใหม่" })).toHaveAttribute("href", "/admin/articles/new");
  await expect(page.getByRole("link", { name: "เพิ่มหมวดหมู่" })).toHaveAttribute("href", "/admin/categories");

  // Needs action: the article just published in Thai only is the newest row.
  const needs = page.getByTestId("dash-needs");
  const mine = needs.getByTestId("dash-needs-row").filter({ hasText: title });
  await expect(needs.getByTestId("dash-needs-row").first()).toContainText(title);
  await expect(mine).toContainText(`หมวดภาพรวม ${stamp} · มีเฉพาะภาษาไทย`);
  await expect(mine.getByRole("link", { name: `เพิ่มคำแปล ${title}` })).toHaveAttribute("href", `/admin/articles/${article.id}`);

  // The pills choose a group without leaving the page.
  await needs.getByTestId("dash-needs-pill-aiDraft").click();
  await expect(needs.getByTestId("dash-needs-pill-aiDraft")).toHaveAttribute("aria-pressed", "true");
  await expect(mine).toHaveCount(0);
  await needs.getByTestId("dash-needs-pill-noEnglish").click();
  await expect(mine).toHaveCount(1);

  // The index card, the recent edits and the most viewed card.
  await expect(page.getByTestId("dash-index")).toContainText("คำแปลที่เผยแพร่แล้ว");
  await expect(page.getByTestId("dash-index-READY")).toHaveText(/^[\d,]+$/);
  const recent = page.getByTestId("dash-recent").getByTestId("dash-recent-row").first();
  await expect(recent).toContainText(title);
  await expect(recent).toContainText(`หมวดภาพรวม ${stamp} · ไทย`);
  await expect(recent).toContainText(E2E_ADMIN.name);
  await expect(recent.locator("time")).toHaveText(/เมื่อสักครู่|นาทีที่แล้ว/);
  await expect(page.getByTestId("dash-top")).toBeVisible();

  // AI usage: the worker (AI_PROVIDER=fake) indexes the article, which records a call for today.
  await expect
    .poll(
      async () => {
        await page.reload();
        return page.getByTestId("dash-usage-chart").count();
      },
      { timeout: 30_000 },
    )
    .toBe(1);
  const usage = page.getByTestId("dash-usage");
  await expect(usage.getByTestId("dash-usage-summary")).toContainText("ใน 30 วันล่าสุดเรียกใช้ AI");
  await expect(usage.getByTestId("dash-usage-legend-EMBED_DOCUMENT")).toContainText("ทำดัชนีเอกสาร");
  await usage.getByText("แสดงเป็นตาราง").click();
  await expect(usage.locator("tbody tr")).toHaveCount(30);

  // Users: an ADMIN sees the counts.
  const users = page.getByTestId("dash-users");
  await expect(users).toContainText("เฉพาะ ADMIN");
  await expect(users.getByTestId("dash-users-ADMIN").locator("dd")).toHaveText(/^[1-9][\d,]*$/);
  await expect(users.getByTestId("dash-users-SUPERVISOR").locator("dd")).toHaveText(/^[\d,]+$/);
  await expect(users.getByRole("link", { name: "จัดการผู้ใช้" })).toHaveAttribute("href", "/admin/users");

  // "See all" opens the article list with the same filter.
  await needs.getByTestId("dash-needs-pill-noEnglish").click();
  await needs.getByTestId("dash-needs-all").click();
  await expect(page).toHaveURL(/\/admin\/articles\?needs=noEnglish$/);
  await expect(page.getByLabel("ต้องดำเนินการ")).toHaveValue("noEnglish");
  await expect(page.getByRole("row").filter({ hasText: title })).toHaveCount(1);
});

test("a staff member sees the overview without the users card and without the admin-only menu entries", async ({ page, browser }) => {
  await signInAsAdmin(page);
  await lowerStaffAccount(page);

  const context = await browser.newContext();
  const staff = await context.newPage();
  try {
    await signIn(staff, E2E_STAFF);
    await expect(staff.getByRole("heading", { level: 1, name: `สวัสดี ${E2E_STAFF.name}` })).toBeVisible();
    await expect(staff.getByTestId("admin-navbar").getByTestId("admin-role")).toHaveText("STAFF");
    for (const kpi of KPIS) await expect(staff.getByTestId(`dash-kpi-${kpi}-value`), kpi).toBeVisible();
    await expect(staff.getByTestId("dash-needs")).toBeVisible();
    await expect(staff.getByTestId("dash-index")).toBeVisible();
    await expect(staff.getByTestId("dash-recent")).toBeVisible();
    await expect(staff.getByTestId("dash-usage")).toBeVisible();
    await expect(staff.getByTestId("dash-users")).toHaveCount(0);
    await expect(staff.getByText("จัดการผู้ใช้")).toHaveCount(0);

    const nav = staff.getByTestId("admin-sidebar").getByRole("navigation", { name: "เมนูหลังบ้าน" });
    await expect(nav.getByRole("link", { name: "บทความ" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "ผู้ใช้" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "ตั้งค่า" })).toHaveCount(0);
    await expect(nav.getByText("ผู้ดูแลระบบ")).toHaveCount(0);

    // An admin-only page still answers 403, inside the frame.
    const response = await staff.goto("/admin/users");
    expect(response?.status()).toBe(403);
    await expect(staff.getByTestId("admin-only-forbidden")).toBeVisible();
    await expect(staff.getByTestId("admin-sidebar")).toBeVisible();

    // Staff may ask for the failed index jobs again (spec §5: re-indexing is staff work).
    const retry = await staff.request.post("/api/v1/admin/articles/reindex-failed", { headers: { origin: E2E_ENV.APP_URL } });
    expect(retry.status()).toBe(200);
  } finally {
    await context.close();
  }
});
