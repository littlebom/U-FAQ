import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as categoriesRoute } from "@/app/api/v1/public/categories/route";
import { GET as articlesRoute } from "@/app/api/v1/public/articles/route";
import { GET as articleRoute } from "@/app/api/v1/public/articles/[slug]/route";
import { getPublicArticle, getPublicCategory, listPublicArticles, listPublicCategories } from "@/features/articles/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { apiRequest, ctx, resetContent } from "./content-helpers";

beforeEach(resetContent);

afterAll(async () => {
  await prisma.$disconnect();
});

type Seed = { title: string; slug: string; status?: "DRAFT" | "PUBLISHED"; content?: string; excerpt?: string };

/** Writes rows directly, the way the article service would have left them. */
async function seedArticle(opts: { th: Seed; en?: Seed; type?: "FAQ" | "GUIDE"; categoryId?: string; sortOrder?: number; viewCount?: number }) {
  const article = await prisma.article.create({
    data: { type: opts.type ?? "FAQ", categoryId: opts.categoryId, sortOrder: opts.sortOrder ?? 0, viewCount: opts.viewCount ?? 0 },
  });
  for (const [locale, seed] of [["th", opts.th], ["en", opts.en]] as const) {
    if (!seed) continue;
    const content = seed.content ?? `<p>${seed.title}</p>`;
    await prisma.articleTranslation.create({
      data: {
        articleId: article.id,
        locale,
        title: seed.title,
        slug: seed.slug,
        excerpt: seed.excerpt ?? null,
        content,
        contentText: content.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(),
        status: seed.status ?? "PUBLISHED",
        publishedAt: (seed.status ?? "PUBLISHED") === "PUBLISHED" ? new Date() : null,
      },
    });
  }
  return article;
}

async function seedCategory(slug: string, opts: { th: string; en?: string; sortOrder?: number; isActive?: boolean }) {
  return prisma.category.create({
    data: {
      slug,
      sortOrder: opts.sortOrder ?? 0,
      isActive: opts.isActive ?? true,
      translations: { create: [{ locale: "th", name: opts.th }, ...(opts.en ? [{ locale: "en" as const, name: opts.en }] : [])] },
    },
  });
}

describe("public categories", () => {
  it("lists active categories in order, in the visitor's language, counting published articles only", async () => {
    const fees = await seedCategory("fees", { th: "ค่าธรรมเนียม", sortOrder: 1 });
    const reg = await seedCategory("registration", { th: "ทะเบียน", en: "Registration", sortOrder: 0 });
    await seedCategory("hidden", { th: "ซ่อน", isActive: false });
    await seedArticle({ categoryId: reg.id, th: { title: "ก", slug: "a" } });
    await seedArticle({ categoryId: reg.id, th: { title: "ข", slug: "b", status: "DRAFT" } });
    await seedArticle({ categoryId: fees.id, th: { title: "ค", slug: "c" }, en: { title: "C", slug: "c-en", status: "DRAFT" } });

    expect((await listPublicCategories("th")).map((c) => [c.slug, c.name, c.articleCount])).toEqual([
      ["registration", "ทะเบียน", 1],
      ["fees", "ค่าธรรมเนียม", 1],
    ]);
    expect((await listPublicCategories("en")).map((c) => c.name)).toEqual(["Registration", "ค่าธรรมเนียม"]);

    expect(await getPublicCategory("en", "registration")).toMatchObject({ id: reg.id, name: "Registration" });
    expect(await getPublicCategory("th", "hidden")).toBeNull();
    expect(await getPublicCategory("th", "nope")).toBeNull();
  });
});

describe("public article lists", () => {
  it("shows published articles only; in English, the English title when published and the Thai one otherwise", async () => {
    const reg = await seedCategory("registration", { th: "ทะเบียน", en: "Registration" });
    await seedArticle({ sortOrder: 0, categoryId: reg.id, th: { title: "ทั้งสองภาษา", slug: "both-th" }, en: { title: "Both", slug: "both-en" } });
    await seedArticle({ sortOrder: 1, type: "GUIDE", th: { title: "ไทยอย่างเดียว", slug: "th-only", content: "<p>เนื้อหาไทย</p>" } });
    await seedArticle({ sortOrder: 2, th: { title: "อังกฤษยังร่าง", slug: "en-draft-th" }, en: { title: "Draft", slug: "en-draft-en", status: "DRAFT" } });
    await seedArticle({ sortOrder: 3, th: { title: "ร่าง", slug: "draft", status: "DRAFT" } });

    expect((await listPublicArticles({ locale: "th" })).map((a) => a.title)).toEqual(["ทั้งสองภาษา", "ไทยอย่างเดียว", "อังกฤษยังร่าง"]);

    const english = await listPublicArticles({ locale: "en" });
    expect(english.map((a) => [a.title, a.slug, a.contentLocale])).toEqual([
      ["Both", "both-en", "en"],
      ["ไทยอย่างเดียว", "th-only", "th"],
      ["อังกฤษยังร่าง", "en-draft-th", "th"],
    ]);
    expect(english[0].category).toEqual({ slug: "registration", name: "Registration" });
    expect(english[1]).toMatchObject({ type: "GUIDE", category: null, excerpt: "เนื้อหาไทย" });
  });

  it("filters by category and type, orders by views, limits, and leaves one article out", async () => {
    const reg = await seedCategory("registration", { th: "ทะเบียน" });
    const a = await seedArticle({ categoryId: reg.id, viewCount: 1, th: { title: "หนึ่ง", slug: "one" } });
    await seedArticle({ categoryId: reg.id, type: "GUIDE", viewCount: 9, th: { title: "สอง", slug: "two" } });
    await seedArticle({ viewCount: 5, th: { title: "สาม", slug: "three" } });

    const titles = async (params: Omit<Parameters<typeof listPublicArticles>[0], "locale">) =>
      (await listPublicArticles({ locale: "th", ...params })).map((article) => article.title);

    expect(await titles({ categoryId: reg.id })).toHaveLength(2);
    expect(await titles({ categoryId: reg.id, type: "GUIDE" })).toEqual(["สอง"]);
    expect(await titles({ orderBy: "views" })).toEqual(["สอง", "สาม", "หนึ่ง"]);
    expect(await titles({ orderBy: "views", limit: 1 })).toEqual(["สอง"]);
    expect(await titles({ categoryId: reg.id, excludeId: a.id })).toEqual(["สอง"]);
  });
});

describe("one public article", () => {
  it("returns the article in the URL's language, sanitized again, with ids for the table of contents", async () => {
    const reg = await seedCategory("registration", { th: "ทะเบียน", en: "Registration" });
    const article = await seedArticle({
      categoryId: reg.id,
      th: { title: "วิธีลงทะเบียน", slug: "วิธีลงทะเบียน-ab12cd", content: '<h2>ขั้นที่หนึ่ง</h2><p onclick="x()">กรอกแบบฟอร์ม</p><script>alert(1)</script>' },
      en: { title: "How to enrol", slug: "how-to-enrol-ef34gh", content: "<p>Fill in the form</p>", excerpt: "Short" },
    });

    const th = await getPublicArticle("th", "วิธีลงทะเบียน-ab12cd");
    expect(th).toMatchObject({
      kind: "found",
      article: {
        id: article.id,
        title: "วิธีลงทะเบียน",
        slug: "วิธีลงทะเบียน-ab12cd",
        contentLocale: "th",
        html: '<h2 id="sec-1">ขั้นที่หนึ่ง</h2><p>กรอกแบบฟอร์ม</p>',
        toc: [{ id: "sec-1", text: "ขั้นที่หนึ่ง", level: 2 }],
        excerpt: "ขั้นที่หนึ่ง กรอกแบบฟอร์ม alert(1)",
        categoryId: reg.id,
        category: { slug: "registration", name: "ทะเบียน" },
        alternates: { th: "วิธีลงทะเบียน-ab12cd", en: "how-to-enrol-ef34gh" },
      },
    });

    const en = await getPublicArticle("en", "how-to-enrol-ef34gh");
    expect(en).toMatchObject({ kind: "found", article: { title: "How to enrol", contentLocale: "en", excerpt: "Short", category: { name: "Registration" } } });
  });

  it("redirects a slug of the other language to this language's slug", async () => {
    await seedArticle({ th: { title: "ไทย", slug: "thai-slug" }, en: { title: "English", slug: "english-slug" } });
    expect(await getPublicArticle("en", "thai-slug")).toEqual({ kind: "redirect", slug: "english-slug" });
    expect(await getPublicArticle("th", "english-slug")).toEqual({ kind: "redirect", slug: "thai-slug" });
  });

  it("shows the Thai text in /en when English is missing or still a draft", async () => {
    await seedArticle({ th: { title: "ไทยอย่างเดียว", slug: "th-only" } });
    await seedArticle({ th: { title: "อังกฤษยังร่าง", slug: "half" }, en: { title: "Draft", slug: "half-en", status: "DRAFT" } });

    expect(await getPublicArticle("en", "th-only")).toMatchObject({
      kind: "found",
      article: { title: "ไทยอย่างเดียว", contentLocale: "th", alternates: { th: "th-only" } },
    });
    expect(await getPublicArticle("en", "half")).toMatchObject({ kind: "found", article: { title: "อังกฤษยังร่าง", contentLocale: "th" } });
    expect(await getPublicArticle("en", "half-en")).toEqual({ kind: "missing" });
  });

  it("does not find a draft or an unknown slug, and hides a hidden category", async () => {
    const hidden = await seedCategory("hidden", { th: "ซ่อน", isActive: false });
    await seedArticle({ th: { title: "ร่าง", slug: "draft", status: "DRAFT" } });
    await seedArticle({ categoryId: hidden.id, th: { title: "ในหมวดที่ซ่อน", slug: "in-hidden" } });

    expect(await getPublicArticle("th", "draft")).toEqual({ kind: "missing" });
    expect(await getPublicArticle("th", "nope")).toEqual({ kind: "missing" });
    expect(await getPublicArticle("th", "in-hidden")).toMatchObject({ kind: "found", article: { category: null, categoryId: null } });
    // Readable by URL, but in no list (decision 15).
    expect(await listPublicArticles({ locale: "th", orderBy: "views" })).toEqual([]);

    // A published English row beside a Thai draft cannot come from the service; if it exists, it is still not public.
    await seedArticle({ th: { title: "ร่าง", slug: "orphan-th", status: "DRAFT" }, en: { title: "Orphan", slug: "orphan-en" } });
    expect(await getPublicArticle("en", "orphan-en")).toEqual({ kind: "missing" });
  });
});

describe("public API", () => {
  it("GET /api/v1/public/categories answers in the asked language and refuses an unknown one", async () => {
    await seedCategory("registration", { th: "ทะเบียน", en: "Registration" });
    const res = await categoriesRoute(apiRequest("GET", "/api/v1/public/categories?locale=en"));
    expect(res.status).toBe(200);
    expect((await res.json()).data).toMatchObject([{ slug: "registration", name: "Registration", articleCount: 0 }]);
    expect((await categoriesRoute(apiRequest("GET", "/api/v1/public/categories?locale=fr"))).status).toBe(422);
  });

  it("GET /api/v1/public/articles filters by category slug and type", async () => {
    const reg = await seedCategory("registration", { th: "ทะเบียน" });
    await seedArticle({ categoryId: reg.id, th: { title: "ในหมวด", slug: "in" } });
    await seedArticle({ type: "GUIDE", th: { title: "นอกหมวด", slug: "out" } });

    const titles = async (query: string) =>
      (await (await articlesRoute(apiRequest("GET", `/api/v1/public/articles${query}`))).json()).data.map((a: { title: string }) => a.title);

    expect(await titles("")).toHaveLength(2);
    expect(await titles("?locale=th&category=registration")).toEqual(["ในหมวด"]);
    expect(await titles("?type=GUIDE")).toEqual(["นอกหมวด"]);
    expect(await titles("?category=nope")).toEqual([]);

    await prisma.category.update({ where: { id: reg.id }, data: { isActive: false } });
    expect(await titles("")).toEqual(["นอกหมวด"]);
  });

  it("GET /api/v1/public/articles/[slug] returns the article, counts one view and leaves updated_at alone", async () => {
    const article = await seedArticle({ th: { title: "วิธี", slug: "วิธี-ab12cd" }, en: { title: "How", slug: "how-ef34gh" } });
    const before = await prisma.article.findUniqueOrThrow({ where: { id: article.id } });
    const encoded = encodeURIComponent("วิธี-ab12cd");

    const res = await articleRoute(apiRequest("GET", `/api/v1/public/articles/${encoded}?locale=th`), ctx({ slug: encoded }));
    expect(res.status).toBe(200);
    expect((await res.json()).data).toMatchObject({ title: "วิธี", html: "<p>วิธี</p>" });

    // A slug of the other language still answers with this language's article.
    const crossed = await articleRoute(apiRequest("GET", `/api/v1/public/articles/${encoded}?locale=en`), ctx({ slug: encoded }));
    expect((await crossed.json()).data).toMatchObject({ title: "How", slug: "how-ef34gh" });

    const after = await prisma.article.findUniqueOrThrow({ where: { id: article.id } });
    expect(after.viewCount).toBe(2);
    expect(after.updatedAt).toEqual(before.updatedAt);
  });

  it("GET /api/v1/public/articles/[slug] answers 404 for a draft", async () => {
    const article = await seedArticle({ th: { title: "ร่าง", slug: "draft", status: "DRAFT" } });
    const res = await articleRoute(apiRequest("GET", "/api/v1/public/articles/draft"), ctx({ slug: "draft" }));
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ success: false, error: { code: "NOT_FOUND" } });
    expect((await prisma.article.findUniqueOrThrow({ where: { id: article.id } })).viewCount).toBe(0);
  });
});
