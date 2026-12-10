import { expect, test } from "@playwright/test";
import { adminApi, signInAsAdmin } from "./staff";

type Saved = { id: string; th: { slug: string }; en: { slug: string } | null };

test("anyone reads a published article in Thai and in English, and the language switch moves between them", async ({ page, browser }) => {
  const stamp = Date.now();
  await signInAsAdmin(page);
  const category = await adminApi<{ id: string }>(page, "post", "/api/v1/admin/categories", {
    slug: `e2e-portal-${stamp}`,
    th: { name: `หมวดพอร์ทัล ${stamp}`, description: "คำอธิบายหมวด" },
    en: { name: `Portal cat ${stamp}` },
  });
  const article = await adminApi<Saved>(page, "post", "/api/v1/admin/articles", {
    type: "GUIDE",
    categoryId: category.id,
    th: { title: `วิธีใช้งาน ${stamp}`, content: "<h2>ขั้นตอนแรก</h2><p>เนื้อหาภาษาไทย</p>", status: "PUBLISHED" },
    en: { title: `How to use ${stamp}`, content: "<h2>First step</h2><p>English content</p>", status: "PUBLISHED" },
  });

  // A visitor who is not signed in.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto("/th");
  // The test database has more categories than the home page shows at first: open the rest when this one is among them.
  const more = visitor.getByTestId("category-pills").locator("summary");
  if (await more.isVisible()) await more.click();
  await visitor.getByRole("link", { name: new RegExp(`^หมวดพอร์ทัล ${stamp}`) }).click();
  await expect(visitor).toHaveURL(new RegExp(`/th/c/e2e-portal-${stamp}$`));
  await expect(visitor.getByRole("heading", { level: 1, name: `หมวดพอร์ทัล ${stamp}` })).toBeVisible();
  await expect(visitor.getByRole("heading", { level: 2, name: "คู่มือ" })).toBeVisible();

  await visitor.getByRole("link", { name: new RegExp(`อ่านคู่มือ.*วิธีใช้งาน ${stamp}`) }).click();
  await expect(visitor).toHaveURL(new RegExp(`/th/a/${encodeURIComponent(article.th.slug)}$`));
  await expect(visitor.getByRole("heading", { level: 1, name: `วิธีใช้งาน ${stamp}` })).toBeVisible();
  await expect(visitor.getByTestId("article-body")).toContainText("เนื้อหาภาษาไทย");
  await expect(visitor.getByRole("navigation", { name: "ในหน้านี้" }).getByRole("link", { name: "ขั้นตอนแรก" })).toHaveAttribute(
    "href",
    "#sec-1",
  );

  // The switch keeps the Thai slug in the URL; the page redirects to the English address.
  await visitor.getByRole("button", { name: "English" }).click();
  await expect(visitor).toHaveURL(new RegExp(`/en/a/${article.en!.slug}$`));
  await expect(visitor.locator("html")).toHaveAttribute("lang", "en");
  await expect(visitor.getByRole("heading", { level: 1, name: `How to use ${stamp}` })).toBeVisible();
  await expect(visitor.getByTestId("article-body")).toContainText("English content");
  await expect(visitor.getByTestId("translation-notice")).toHaveCount(0);
  await expect(
    visitor.getByRole("navigation", { name: "You are here" }).getByRole("link", { name: `Portal cat ${stamp}` }),
  ).toHaveAttribute("href", `/en/c/e2e-portal-${stamp}`);
  await visitor.context().close();
});

test("a Thai-only article shows in English pages with a notice; a draft is not listed and answers 404", async ({ page, browser }) => {
  const stamp = Date.now();
  await signInAsAdmin(page);
  const category = await adminApi<{ id: string }>(page, "post", "/api/v1/admin/categories", {
    slug: `e2e-draft-${stamp}`,
    th: { name: `หมวดร่าง ${stamp}` },
  });
  const thaiOnly = await adminApi<Saved>(page, "post", "/api/v1/admin/articles", {
    categoryId: category.id,
    th: { title: `ไทยอย่างเดียว ${stamp}`, content: "<p>มีเฉพาะภาษาไทย</p>", status: "PUBLISHED" },
  });
  const draft = await adminApi<Saved>(page, "post", "/api/v1/admin/articles", {
    categoryId: category.id,
    th: { title: `ยังไม่เผยแพร่ ${stamp}`, content: "<p>ร่าง</p>" },
  });

  const visitor = await (await browser.newContext()).newPage();

  await visitor.goto(`/en/c/e2e-draft-${stamp}`);
  await expect(visitor.getByRole("link", { name: new RegExp(`ไทยอย่างเดียว ${stamp}`) })).toBeVisible();
  await expect(visitor.getByText(`ยังไม่เผยแพร่ ${stamp}`)).toHaveCount(0);

  const shown = await visitor.goto(`/en/a/${encodeURIComponent(thaiOnly.th.slug)}`);
  expect(shown?.status()).toBe(200);
  await expect(visitor.getByTestId("translation-notice")).toBeVisible();
  await expect(visitor.getByTestId("article-body")).toContainText("มีเฉพาะภาษาไทย");
  await expect(visitor.getByTestId("article-body")).toHaveAttribute("lang", "th");

  const hidden = await visitor.goto(`/th/a/${encodeURIComponent(draft.th.slug)}`);
  expect(hidden?.status()).toBe(404);
  await expect(visitor.getByTestId("portal-not-found")).toBeVisible();

  // Unpublishing takes the article off the Portal at once.
  await adminApi<Saved>(page, "patch", `/api/v1/admin/articles/${thaiOnly.id}`, {
    th: { title: `ไทยอย่างเดียว ${stamp}`, content: "<p>มีเฉพาะภาษาไทย</p>", status: "DRAFT" },
  });
  const gone = await visitor.goto(`/th/a/${encodeURIComponent(thaiOnly.th.slug)}`);
  expect(gone?.status()).toBe(404);
  await visitor.context().close();
});
