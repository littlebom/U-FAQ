import { expect, test } from "@playwright/test";
import { adminApi, signInAsAdmin } from "./staff";

const SAVE = { name: "บันทึก", exact: true } as const;
const DRAFT = { name: "ร่างคำแปลด้วย AI" } as const;

// Spec §11, E2E path 1 in full. The worker runs with AI_PROVIDER=fake: a draft is "[fake] " and the Thai text.
test("staff write a Thai article, draft the English with AI, review it and publish both; a visitor finds both", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const stamp = Date.now();
  const th = page.getByTestId("panel-th");
  const en = page.getByTestId("panel-en");
  const englishEditor = en.getByRole("textbox", { name: "เนื้อหา (ภาษาอังกฤษ)" });

  await signInAsAdmin(page, "/admin/articles/new");
  await th.getByLabel("ชื่อเรื่อง").fill(`ทุนวิจัย ${stamp}`);
  await th.getByRole("textbox", { name: "เนื้อหา (ภาษาไทย)" }).click();
  await page.keyboard.type("ขั้นตอนการขอทุนวิจัยสำหรับนิสิต");
  await th.getByLabel("สถานะ").selectOption("PUBLISHED");

  // A new article is saved first: the AI translates the saved Thai text.
  await page.getByRole("tab", { name: "ภาษาอังกฤษ" }).click();
  await expect(en.getByRole("button", DRAFT)).toBeDisabled();
  await expect(en.getByText("บันทึกบทความก่อน")).toBeVisible();
  await page.getByRole("button", SAVE).click();
  await page.waitForURL(/\/admin\/articles\/[0-9a-f-]{36}$/);
  const id = new URL(page.url()).pathname.split("/").pop()!;

  // Draft.
  await page.getByRole("tab", { name: "ภาษาอังกฤษ" }).click();
  await en.getByRole("button", DRAFT).click();
  await expect(page.getByTestId("draft-status")).toContainText("ร่างคำแปลเสร็จแล้ว", { timeout: 30_000 });
  await expect(en.getByLabel("ชื่อเรื่อง")).toHaveValue(`[fake] ทุนวิจัย ${stamp}`);
  await expect(englishEditor).toContainText("[fake]");
  await expect(englishEditor).toContainText("ขั้นตอนการขอทุนวิจัยสำหรับนิสิต");

  // An AI draft cannot be published before a person has saved it.
  await expect(en.getByLabel("สถานะ").locator("option[value=PUBLISHED]")).toBeDisabled();
  await expect(page.getByTestId("ai-draft-note")).toBeVisible();

  // Review, save, then publish.
  await en.getByLabel("ชื่อเรื่อง").fill(`Research grant ${stamp}`);
  await page.getByRole("button", SAVE).click();
  await expect(page.getByTestId("article-saved")).toBeVisible();
  await expect(page.getByTestId("ai-draft-note")).toHaveCount(0);
  await expect(page.getByTestId("draft-status")).toHaveCount(0);
  await en.getByLabel("สถานะ").selectOption("PUBLISHED");
  await page.getByRole("button", SAVE).click();
  await expect(page.getByTestId("public-link-en")).toBeVisible();

  // A published English text is never drafted over.
  await expect(en.getByRole("button", DRAFT)).toBeDisabled();
  await expect(en.getByText("ฉบับภาษาอังกฤษเผยแพร่อยู่")).toBeVisible();

  // The worker indexes both languages.
  await page.goto("/admin/articles?status=PUBLISHED");
  for (const lang of ["th", "en"] as const) {
    await expect
      .poll(
        async () => {
          await page.reload();
          return page.getByTestId(`index-${id}-${lang}`).textContent();
        },
        { timeout: 30_000 },
      )
      .toContain("พร้อมค้นหา");
  }

  // A visitor who is not signed in finds the article in both languages.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(`/th/search?q=${encodeURIComponent(`ทุนวิจัย ${stamp}`)}`);
  await expect(visitor.getByRole("link", { name: new RegExp(`ทุนวิจัย ${stamp}`) }).first()).toBeVisible();
  await visitor.goto(`/en/search?q=${encodeURIComponent(`Research grant ${stamp}`)}`);
  const english = visitor.getByRole("link", { name: new RegExp(`Research grant ${stamp}`) }).first();
  await expect(english).toBeVisible();
  await expect(english).not.toContainText("In Thai");
  await visitor.context().close();
});

test("drafting over an existing English text asks first", async ({ page }) => {
  const stamp = Date.now();
  await signInAsAdmin(page);
  const saved = await adminApi<{ id: string }>(page, "post", "/api/v1/admin/articles", {
    th: { title: `ปฏิทินการศึกษา ${stamp}`, content: `<p>วันเปิดภาคเรียน ${stamp}</p>` },
    en: { title: `Old English ${stamp}`, content: "<p>Written by hand</p>" },
  });
  const en = page.getByTestId("panel-en");
  await page.goto(`/admin/articles/${saved.id}`);
  await page.getByRole("tab", { name: "ภาษาอังกฤษ" }).click();

  // "No" keeps the English text.
  let question = "";
  page.once("dialog", (dialog) => {
    question = dialog.message();
    void dialog.dismiss();
  });
  await en.getByRole("button", DRAFT).click();
  expect(question).toContain("เขียนทับ");
  await expect(page.getByTestId("draft-status")).toHaveCount(0);
  await expect(en.getByLabel("ชื่อเรื่อง")).toHaveValue(`Old English ${stamp}`);

  // "Yes" replaces it with the draft.
  page.once("dialog", (dialog) => void dialog.accept());
  await en.getByRole("button", DRAFT).click();
  await expect(page.getByTestId("draft-status")).toContainText("ร่างคำแปลเสร็จแล้ว", { timeout: 30_000 });
  await expect(en.getByLabel("ชื่อเรื่อง")).toHaveValue(`[fake] ปฏิทินการศึกษา ${stamp}`);
  await expect(en.getByRole("textbox", { name: "เนื้อหา (ภาษาอังกฤษ)" })).toContainText(`วันเปิดภาคเรียน ${stamp}`);
});

test("a failed draft leaves English untouched and can be tried again", async ({ page }) => {
  test.setTimeout(180_000); // three attempts, 10 s and 20 s apart
  const stamp = Date.now();
  await signInAsAdmin(page);
  // The fake provider fails on "[[fail]]" (FAKE_FAIL_MARK).
  const saved = await adminApi<{ id: string }>(page, "post", "/api/v1/admin/articles", {
    th: { title: `ทดสอบล้มเหลว [[fail]] ${stamp}`, content: "<p>เนื้อหาสำหรับทดสอบ</p>" },
  });
  const th = page.getByTestId("panel-th");
  const en = page.getByTestId("panel-en");
  await page.goto(`/admin/articles/${saved.id}`);
  await page.getByRole("tab", { name: "ภาษาอังกฤษ" }).click();

  await en.getByRole("button", DRAFT).click();
  await expect(page.getByTestId("draft-status")).toContainText("กำลังแปล");
  await expect(page.getByRole("button", SAVE)).toBeDisabled();
  await expect(page.getByTestId("draft-failed")).toContainText("ร่างคำแปลไม่สำเร็จ", { timeout: 90_000 });
  await expect(en.getByLabel("ชื่อเรื่อง")).toHaveValue("");
  const retry = en.getByRole("button", { name: "ลองใหม่", exact: true });
  await expect(retry).toBeEnabled();

  // Fix the Thai text, save, and try again.
  await page.getByRole("tab", { name: "ภาษาไทย" }).click();
  await th.getByLabel("ชื่อเรื่อง").fill(`ทดสอบแก้แล้ว ${stamp}`);
  await page.getByRole("button", SAVE).click();
  await expect(page.getByTestId("article-saved")).toBeVisible();
  await page.getByRole("tab", { name: "ภาษาอังกฤษ" }).click();
  await retry.click();
  await expect(page.getByTestId("draft-status")).toContainText("ร่างคำแปลเสร็จแล้ว", { timeout: 30_000 });
  await expect(en.getByLabel("ชื่อเรื่อง")).toHaveValue(`[fake] ทดสอบแก้แล้ว ${stamp}`);
});
