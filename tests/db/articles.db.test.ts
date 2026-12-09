import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { GET as listRoute, POST as createRoute } from "@/app/api/v1/admin/articles/route";
import { DELETE as deleteRoute, GET as getRoute, PATCH as patchRoute } from "@/app/api/v1/admin/articles/[id]/route";
import { createArticle, updateArticle } from "@/features/articles/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { apiRequest, ctx, resetContent, signedIn } from "./content-helpers";

const PATH = "/api/v1/admin/articles";

beforeEach(resetContent);

afterAll(async () => {
  await prisma.$disconnect();
});

const post = (cookie: string, body: unknown) => createRoute(apiRequest("POST", PATH, { cookie, body }));
const patch = (cookie: string, id: string, body: unknown) =>
  patchRoute(apiRequest("PATCH", `${PATH}/${id}`, { cookie, body }), ctx({ id }));
const translation = (articleId: string, locale: "th" | "en") =>
  prisma.articleTranslation.findUnique({ where: { articleId_locale: { articleId, locale } } });

/** One chunk for a translation, as plan 1D's indexer would write it. */
async function insertChunk(translationId: string, articleId: string, locale: "th" | "en") {
  const vector = `[${Array.from({ length: 768 }, (_, i) => (i === 0 ? 1 : 0)).join(",")}]`;
  await prisma.$executeRaw`
    INSERT INTO article_chunks (id, translation_id, article_id, locale, chunk_index, chunk_text, content_hash, embedding, updated_at)
    VALUES (gen_random_uuid(), ${translationId}::uuid, ${articleId}::uuid, ${locale}::"Locale", 0, 'chunk', 'hash', ${vector}::vector, now())`;
}

describe("access to /api/v1/admin/articles", () => {
  it("answers 401 without a session and 403 to a USER, on every handler", async () => {
    const id = randomUUID();
    expect((await listRoute(apiRequest("GET", PATH))).status).toBe(401);
    expect((await createRoute(apiRequest("POST", PATH, { body: {} }))).status).toBe(401);
    expect((await getRoute(apiRequest("GET", `${PATH}/${id}`), ctx({ id }))).status).toBe(401);
    expect((await patchRoute(apiRequest("PATCH", `${PATH}/${id}`, { body: {} }), ctx({ id }))).status).toBe(401);
    expect((await deleteRoute(apiRequest("DELETE", `${PATH}/${id}`), ctx({ id }))).status).toBe(401);

    const { cookie } = await signedIn("USER");
    expect((await listRoute(apiRequest("GET", PATH, { cookie }))).status).toBe(403);
    expect((await post(cookie, { th: { title: "ก", content: "" } })).status).toBe(403);
    expect(await prisma.article.count()).toBe(0);
  });

  it("refuses another origin (403), a body that is not JSON (400) and a missing Thai title (422)", async () => {
    const { cookie } = await signedIn("STAFF");
    const body = { th: { title: "ก", content: "" } };
    expect((await createRoute(apiRequest("POST", PATH, { cookie, body, origin: "https://evil.example" }))).status).toBe(403);
    expect((await createRoute(apiRequest("POST", PATH, { cookie, rawBody: "{nope" }))).status).toBe(400);
    expect((await post(cookie, { th: { title: " ", content: "" } })).status).toBe(422);
    expect((await post(cookie, { en: { title: "English only", content: "" } })).status).toBe(422);
    expect(await prisma.article.count()).toBe(0);
  });
});

describe("creating an article", () => {
  it("saves a Thai draft with sanitized HTML, its plain text, a slug from the title, and the author", async () => {
    const { cookie, userId } = await signedIn("STAFF");
    const res = await post(cookie, {
      type: "GUIDE",
      th: { title: "วิธีรีเซ็ตรหัสผ่าน", content: '<p onclick="x()">เปิดหน้า <strong>บัญชี</strong></p><script>alert(1)</script>' },
    });
    expect(res.status).toBe(201);
    const { data } = await res.json();
    expect(data).toMatchObject({
      type: "GUIDE",
      categoryId: null,
      sortOrder: 0,
      en: null,
      th: { title: "วิธีรีเซ็ตรหัสผ่าน", excerpt: null, content: "<p>เปิดหน้า <strong>บัญชี</strong></p>", status: "DRAFT", publishedAt: null },
    });
    expect(data.th.slug).toMatch(/^วิธีรีเซ็ตรหัสผ่าน-[a-z0-9]+$/);

    expect(await prisma.article.findUniqueOrThrow({ where: { id: data.id } })).toMatchObject({ createdById: userId, viewCount: 0 });
    expect(await translation(data.id, "th")).toMatchObject({
      contentText: "เปิดหน้า บัญชี",
      indexStatus: "NONE",
      aiDrafted: false,
      updatedById: userId,
    });
  });

  it("publishes both languages: first-publication time, PENDING index state, a slug per language, and toIndex", async () => {
    const { userId } = await signedIn("STAFF");
    const category = await prisma.category.create({ data: { slug: "account" } });
    const { article, toIndex } = await createArticle(userId, {
      type: "FAQ",
      categoryId: category.id,
      sortOrder: 2,
      th: { title: "ลืมรหัสผ่าน", excerpt: "คำโปรย", content: "<p>ไทย</p>", status: "PUBLISHED" },
      en: { title: "Forgot password", excerpt: null, content: "<p>English</p>", status: "PUBLISHED" },
    });

    expect(article).toMatchObject({ categoryId: category.id, sortOrder: 2, th: { status: "PUBLISHED", excerpt: "คำโปรย" }, en: { status: "PUBLISHED" } });
    expect(article.th.publishedAt).not.toBeNull();
    expect(article.en!.slug).toMatch(/^forgot-password-[a-z0-9]+$/);
    expect(article.th.slug).not.toBe(article.en!.slug);

    const rows = await prisma.articleTranslation.findMany({ where: { articleId: article.id } });
    expect(rows.map((row) => row.indexStatus)).toEqual(["PENDING", "PENDING"]);
    expect([...toIndex].sort()).toEqual(rows.map((row) => row.id).sort());
  });

  it("refuses English published beside a Thai draft (422 EN_NEEDS_TH_PUBLISHED) and writes nothing", async () => {
    const { cookie } = await signedIn("STAFF");
    const res = await post(cookie, {
      th: { title: "ร่าง", content: "<p>ไทย</p>", status: "DRAFT" },
      en: { title: "Published", content: "<p>English</p>", status: "PUBLISHED" },
    });
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ error: { code: "EN_NEEDS_TH_PUBLISHED" } });
    expect(await prisma.article.count()).toBe(0);
  });

  it("refuses to publish without content (422 CONTENT_REQUIRED) and an unknown category (422 CATEGORY_NOT_FOUND)", async () => {
    const { cookie } = await signedIn("STAFF");
    const empty = await post(cookie, { th: { title: "ว่าง", content: "<p></p>", status: "PUBLISHED" } });
    expect(empty.status).toBe(422);
    expect(await empty.json()).toMatchObject({ error: { code: "CONTENT_REQUIRED" } });

    const lost = await post(cookie, { categoryId: randomUUID(), th: { title: "ก", content: "" } });
    expect(lost.status).toBe(422);
    expect(await lost.json()).toMatchObject({ error: { code: "CATEGORY_NOT_FOUND" } });
    expect(await prisma.article.count()).toBe(0);
  });
});

describe("changing an article", () => {
  it("keeps the slug when the title changes, and the first publication time across unpublish and republish", async () => {
    const { cookie } = await signedIn("STAFF");
    const created = (await (await post(cookie, { th: { title: "หัวข้อเดิม", content: "<p>ก</p>", status: "PUBLISHED" } })).json()).data;

    const renamed = (await (await patch(cookie, created.id, { th: { title: "หัวข้อใหม่", content: "<p>ข</p>" } })).json()).data;
    expect(renamed.th).toMatchObject({ title: "หัวข้อใหม่", slug: created.th.slug, status: "PUBLISHED", publishedAt: created.th.publishedAt });

    const draft = (await (await patch(cookie, created.id, { th: { title: "หัวข้อใหม่", content: "<p>ข</p>", status: "DRAFT" } })).json()).data;
    expect(draft.th).toMatchObject({ status: "DRAFT", publishedAt: created.th.publishedAt });
    expect((await translation(created.id, "th"))!.indexStatus).toBe("NONE");

    const again = (await (await patch(cookie, created.id, { th: { title: "หัวข้อใหม่", content: "<p>ข</p>", status: "PUBLISHED" } })).json()).data;
    expect(again.th.publishedAt).toBe(created.th.publishedAt);
    expect((await translation(created.id, "th"))!.indexStatus).toBe("PENDING");
  });

  it("sets English back to draft with Thai, deletes the chunks of both, and reports nothing to index", async () => {
    const { userId } = await signedIn("STAFF");
    const { article } = await createArticle(userId, {
      type: "FAQ",
      categoryId: null,
      sortOrder: 0,
      th: { title: "ไทย", excerpt: null, content: "<p>ไทย</p>", status: "PUBLISHED" },
      en: { title: "English", excerpt: null, content: "<p>English</p>", status: "PUBLISHED" },
    });
    const th = (await translation(article.id, "th"))!;
    const en = (await translation(article.id, "en"))!;
    await insertChunk(th.id, article.id, "th");
    await insertChunk(en.id, article.id, "en");

    const saved = await updateArticle(userId, article.id, { th: { title: "ไทย", excerpt: null, content: "<p>ไทย</p>", status: "DRAFT" } });

    expect(saved.article.th.status).toBe("DRAFT");
    expect(saved.article.en).toMatchObject({ status: "DRAFT", title: "English" });
    expect(saved.toIndex).toEqual([]);
    expect((await translation(article.id, "en"))!.indexStatus).toBe("NONE");
    expect(await prisma.articleChunk.count()).toBe(0);
  });

  it("refuses to publish English while Thai is a draft, and publishes it once Thai is published", async () => {
    const { cookie } = await signedIn("STAFF");
    const created = (await (await post(cookie, { th: { title: "ไทย", content: "<p>ไทย</p>" } })).json()).data;
    const english = { title: "English", content: "<p>English</p>", status: "PUBLISHED" };

    const refused = await patch(cookie, created.id, { en: english });
    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({ error: { code: "EN_NEEDS_TH_PUBLISHED" } });
    expect(await translation(created.id, "en")).toBeNull();

    const both = await patch(cookie, created.id, { th: { title: "ไทย", content: "<p>ไทย</p>", status: "PUBLISHED" }, en: english });
    expect(both.status).toBe(200);
    expect((await both.json()).data).toMatchObject({ th: { status: "PUBLISHED" }, en: { status: "PUBLISHED" } });
  });

  it("adds English later with its own slug, and deletes it with en: null", async () => {
    const { cookie, userId } = await signedIn("STAFF");
    const created = (await (await post(cookie, { th: { title: "ไทย", content: "<p>ไทย</p>" } })).json()).data;

    const added = (await (await patch(cookie, created.id, { en: { title: "Later English", content: "<p>e</p>" } })).json()).data;
    expect(added.en).toMatchObject({ title: "Later English", status: "DRAFT" });
    expect(added.en.slug).toMatch(/^later-english-[a-z0-9]+$/);
    expect((await translation(created.id, "en"))!.updatedById).toBe(userId);

    const removed = (await (await patch(cookie, created.id, { en: null })).json()).data;
    expect(removed.en).toBeNull();
    expect(removed.th.title).toBe("ไทย");
    expect(await translation(created.id, "en")).toBeNull();
  });

  it("moves an article between categories, and answers 422 for an unknown one and 404 for an unknown article", async () => {
    const { cookie } = await signedIn("STAFF");
    const category = await prisma.category.create({ data: { slug: "fees" } });
    const created = (await (await post(cookie, { categoryId: category.id, th: { title: "ก", content: "" } })).json()).data;

    expect((await (await patch(cookie, created.id, { categoryId: null, type: "GUIDE", sortOrder: 7 })).json()).data).toMatchObject({
      categoryId: null,
      type: "GUIDE",
      sortOrder: 7,
    });
    const lost = await patch(cookie, created.id, { categoryId: randomUUID() });
    expect(lost.status).toBe(422);
    expect(await lost.json()).toMatchObject({ error: { code: "CATEGORY_NOT_FOUND" } });

    const unknown = randomUUID();
    expect((await patch(cookie, unknown, { sortOrder: 1 })).status).toBe(404);
    expect((await patch(cookie, "nope", { sortOrder: 1 })).status).toBe(404);
  });
});

describe("indexing again after a category change", () => {
  it("queues the published translations when the category changes, and not for other changes", async () => {
    const { userId } = await signedIn("STAFF");
    const category = await prisma.category.create({ data: { slug: "fees" } });
    const { article } = await createArticle(userId, {
      type: "FAQ",
      categoryId: null,
      sortOrder: 0,
      th: { title: "ไทย", excerpt: null, content: "<p>ไทย</p>", status: "PUBLISHED" },
      en: { title: "English", excerpt: null, content: "<p>English</p>", status: "DRAFT" },
    });
    const markReady = () =>
      prisma.articleTranslation.updateMany({ where: { articleId: article.id, locale: "th" }, data: { indexStatus: "READY" } });

    await markReady();
    expect((await updateArticle(userId, article.id, { sortOrder: 3 })).toIndex).toEqual([]);
    expect((await translation(article.id, "th"))!.indexStatus).toBe("READY");

    const moved = await updateArticle(userId, article.id, { categoryId: category.id });
    const th = (await translation(article.id, "th"))!;
    expect(th.indexStatus).toBe("PENDING");
    expect(moved.toIndex).toEqual([th.id]);
    expect((await translation(article.id, "en"))!.indexStatus).toBe("NONE");

    // The same category again is not a change.
    await markReady();
    expect((await updateArticle(userId, article.id, { categoryId: category.id })).toIndex).toEqual([]);
    expect((await translation(article.id, "th"))!.indexStatus).toBe("READY");
  });
});

describe("reading and deleting articles", () => {
  it("lists newest change first with paging, and filters by status, type and category", async () => {
    const { cookie } = await signedIn("STAFF");
    const category = await prisma.category.create({ data: { slug: "fees", translations: { create: { locale: "th", name: "ค่าธรรมเนียม" } } } });
    await post(cookie, { type: "FAQ", categoryId: category.id, th: { title: "หนึ่ง", content: "<p>1</p>", status: "PUBLISHED" } });
    await post(cookie, { type: "GUIDE", th: { title: "สอง", content: "<p>2</p>" } });
    await post(cookie, {
      type: "FAQ",
      th: { title: "สาม", content: "<p>3</p>", status: "PUBLISHED" },
      en: { title: "Three", content: "<p>3</p>", status: "DRAFT" },
    });

    const list = async (query: string) => (await listRoute(apiRequest("GET", `${PATH}${query}`, { cookie }))).json();

    const all = await list("");
    expect(all.data.map((row: { th: { title: string } }) => row.th.title)).toEqual(["สาม", "สอง", "หนึ่ง"]);
    expect(all.meta).toEqual({ page: 1, perPage: 20, total: 3, totalPages: 1 });
    expect(all.data[0]).toMatchObject({ type: "FAQ", category: null, th: { status: "PUBLISHED" }, en: { title: "Three", status: "DRAFT" } });
    expect(all.data[2].category).toEqual({ id: category.id, name: "ค่าธรรมเนียม" });

    const titles = async (query: string) => (await list(query)).data.map((row: { th: { title: string } }) => row.th.title);
    expect(await titles("?status=DRAFT")).toEqual(["สาม", "สอง"]);
    expect(await titles("?status=PUBLISHED")).toEqual(["สาม", "หนึ่ง"]);
    expect(await titles("?type=GUIDE")).toEqual(["สอง"]);
    expect(await titles(`?categoryId=${category.id}`)).toEqual(["หนึ่ง"]);
    expect(await titles("?categoryId=none&type=FAQ&status=")).toEqual(["สาม"]);

    const second = await list("?perPage=1&page=2");
    expect(second.data.map((row: { th: { title: string } }) => row.th.title)).toEqual(["สอง"]);
    expect(second.meta).toMatchObject({ page: 2, perPage: 1, total: 3, totalPages: 3 });

    expect((await listRoute(apiRequest("GET", `${PATH}?status=ARCHIVED`, { cookie }))).status).toBe(422);
  });

  it("returns one article, then deletes it with its translations", async () => {
    const { cookie } = await signedIn("ADMIN");
    const created = (await (await post(cookie, { th: { title: "ลบได้", content: "<p>x</p>" }, en: { title: "Deletable", content: "" } })).json()).data;
    const { id } = created;

    const read = await getRoute(apiRequest("GET", `${PATH}/${id}`, { cookie }), ctx({ id }));
    expect((await read.json()).data).toMatchObject({ id, th: { title: "ลบได้" }, en: { title: "Deletable" } });
    expect((await getRoute(apiRequest("GET", `${PATH}/nope`, { cookie }), ctx({ id: "nope" }))).status).toBe(404);

    const res = await deleteRoute(apiRequest("DELETE", `${PATH}/${id}`, { cookie }), ctx({ id }));
    expect(res.status).toBe(200);
    expect(await prisma.articleTranslation.count()).toBe(0);
    expect((await deleteRoute(apiRequest("DELETE", `${PATH}/${id}`, { cookie }), ctx({ id }))).status).toBe(404);
  });
});
