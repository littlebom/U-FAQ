import { expect, test } from "@playwright/test";
import { adminApi, signInAsAdmin } from "./staff";

type Saved = { id: string; th: { slug: string }; en: { slug: string } | null };

test("a visitor finds a published article in Thai and in English; staff see it indexed and can re-index it", async ({ page, browser }) => {
  test.setTimeout(120_000); // three index polls of up to 30 s each
  const stamp = Date.now();
  await signInAsAdmin(page);
  const category = await adminApi<{ id: string }>(page, "post", "/api/v1/admin/categories", {
    slug: `e2e-search-${stamp}`,
    th: { name: `หมวดค้นหา ${stamp}` },
    en: { name: `Search topics ${stamp}` },
  });
  const both = await adminApi<Saved>(page, "post", "/api/v1/admin/articles", {
    categoryId: category.id,
    th: { title: `ลงทะเบียนเรียน ${stamp}`, content: `<p>ขั้นตอนการลงทะเบียนเรียนออนไลน์ รหัส ${stamp}</p>`, status: "PUBLISHED" },
    en: { title: `Course registration ${stamp}`, content: `<p>How to register for courses online, code ${stamp}</p>`, status: "PUBLISHED" },
  });
  await adminApi<Saved>(page, "post", "/api/v1/admin/articles", {
    categoryId: category.id,
    th: { title: `ทุนการศึกษา ${stamp}`, content: `<p>สมัครทุนได้ที่สำนักงาน ${stamp}</p>`, status: "PUBLISHED" },
  });

  // Staff: the worker (AI_PROVIDER=fake) indexes both languages, then again on request.
  await page.goto(`/admin/articles?categoryId=${category.id}`);
  const ready = async (lang: "th" | "en") => {
    await expect
      .poll(
        async () => {
          await page.reload();
          return page.getByTestId(`index-${both.id}-${lang}`).textContent();
        },
        { timeout: 30_000 },
      )
      .toContain("พร้อมค้นหา");
  };
  await ready("th");
  await ready("en");
  await page.getByRole("button", { name: `ทำดัชนีใหม่: ลงทะเบียนเรียน ${stamp}` }).click();
  await expect(page.getByTestId(`index-${both.id}-th`)).toContainText(/รอทำดัชนี|พร้อมค้นหา/);
  // Scoped to the table: Next's route announcer is a role="alert" element on every page.
  await expect(page.locator("table").getByRole("alert")).toHaveCount(0);
  await ready("th");

  // A visitor who is not signed in, from the home page's search box.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto("/th");
  const box = visitor.getByRole("searchbox", { name: "ค้นหาบทความ" });
  await box.fill(`ลงทะเบียนเรียน ${stamp}`);
  await box.press("Enter");
  await expect(visitor).toHaveURL(/\/th\/search\?q=/);
  await expect(visitor.getByRole("heading", { level: 1 })).toContainText(`ลงทะเบียนเรียน ${stamp}`);
  await visitor
    .getByRole("link", { name: new RegExp(`ลงทะเบียนเรียน ${stamp}`) })
    .first()
    .click();
  await expect(visitor).toHaveURL(new RegExp(`/th/a/${encodeURIComponent(both.th.slug)}$`));

  await visitor.goto(`/en/search?q=${encodeURIComponent(`Course registration ${stamp}`)}`);
  await expect(visitor.getByRole("link", { name: new RegExp(`Course registration ${stamp}`) })).toBeVisible();

  await visitor.goto(`/en/search?q=${encodeURIComponent(`ทุนการศึกษา ${stamp}`)}`);
  const thaiOnly = visitor.getByRole("link", { name: new RegExp(`ทุนการศึกษา ${stamp}`) });
  await expect(thaiOnly).toBeVisible();
  await expect(thaiOnly).toContainText("In Thai");
  await visitor.context().close();
});

test("the search page asks for at least two characters and says when nothing matches", async ({ page }) => {
  await page.goto("/th/search?q=%E0%B8%81");
  await expect(page.getByText("พิมพ์อย่างน้อย 2 ตัวอักษร")).toBeVisible();

  const nonsense = `zq${Math.random()
    .toString(36)
    .replace(/[^a-z]/g, "")
    .slice(0, 8)}xj`;
  await page.goto(`/en/search?q=${nonsense}`);
  await expect(page.getByText(`No articles match “${nonsense}”`, { exact: false })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Categories" })).toBeVisible();
});
