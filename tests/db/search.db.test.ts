import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { indexTranslation } from "@/features/search/_internal/index.service";
import { searchArticles, searchKnowledge } from "@/features/search/server";
import { setAiProviderForTests } from "@/shared/lib/ai/provider";
import { prisma } from "@/shared/lib/infra/prisma";
import { resetContent } from "./content-helpers";
import { article, axisProvider, category, staffUser } from "./search-helpers";

const { provider, state } = axisProvider([/รหัสผ่าน|password/i, /ห้องสมุด|library/i]);
let userId: string;

beforeAll(() => setAiProviderForTests(provider));

beforeEach(async () => {
  await resetContent();
  await prisma.$executeRawUnsafe(`TRUNCATE "search_logs", "ai_usage"`);
  state.failing = false;
  userId = await staffUser();
});

afterAll(async () => {
  setAiProviderForTests(null);
  await prisma.$disconnect();
});

/** Creates an article and indexes its translations, as the worker would. */
async function indexed(raw: Record<string, unknown>) {
  const created = await article(userId, raw);
  await indexTranslation(created.th);
  if (created.en) await indexTranslation(created.en);
  return created;
}

const titles = (result: { hits: Array<{ title: string }> }) => result.hits.map((hit) => hit.title);

describe("searchArticles (spec §8)", () => {
  it("finds an article by words and by meaning, with its category and the best chunk as snippet", async () => {
    const categoryId = await category("account", "บัญชี");
    await indexed({ categoryId, th: { title: "วิธีรีเซ็ตรหัสผ่าน", excerpt: "ทำได้เองที่หน้าเข้าสู่ระบบ", content: "<p>กดลิงก์ที่หน้าเข้าสู่ระบบ</p>", status: "PUBLISHED" } });
    await indexed({ th: { title: "เวลาเปิดห้องสมุด", content: "<p>เปิด 8 โมง</p>", status: "PUBLISHED" } });

    const result = await searchArticles({ query: "รีเซ็ตรหัสผ่าน", locale: "th" });
    expect(result.semantic).toBe("ok");
    expect(titles(result)).toEqual(["วิธีรีเซ็ตรหัสผ่าน"]);
    expect(result.hits[0]).toMatchObject({ contentLocale: "th", category: { slug: "account", name: "บัญชี" }, snippet: "กดลิงก์ที่หน้าเข้าสู่ระบบ" });
  });

  it("finds an article by meaning alone when no word matches", async () => {
    await indexed({ th: { title: "นโยบายบัญชี", content: "<p>password policy</p>", status: "PUBLISHED" } });
    expect(titles(await searchArticles({ query: "รหัสผ่าน", locale: "th" }))).toEqual(["นโยบายบัญชี"]);
  });

  it("uses words alone when the query cannot be embedded, and then shows the excerpt", async () => {
    await indexed({ th: { title: "วิธีรีเซ็ตรหัสผ่าน", excerpt: "ทำได้เองที่หน้าเข้าสู่ระบบ", content: "<p>กดลิงก์</p>", status: "PUBLISHED" } });
    state.failing = true;
    const result = await searchArticles({ query: "รีเซ็ตรหัสผ่าน", locale: "th" });
    expect(result.semantic).toBe("unavailable");
    expect(result.hits.map((hit) => [hit.title, hit.snippet])).toEqual([["วิธีรีเซ็ตรหัสผ่าน", "ทำได้เองที่หน้าเข้าสู่ระบบ"]]);
  });

  it("ranks an article found both ways above one found by meaning only", async () => {
    await indexed({ th: { title: "นโยบายบัญชี", content: "<p>password policy</p>", status: "PUBLISHED" } });
    await indexed({ th: { title: "รหัสผ่านอีเมล", content: "<p>ตั้งรหัสผ่านใหม่</p>", status: "PUBLISHED" } });
    expect(titles(await searchArticles({ query: "รหัสผ่าน", locale: "th" }))).toEqual(["รหัสผ่านอีเมล", "นโยบายบัญชี"]);
  });

  it("in English: the English text when it is published, the Thai text otherwise, never both", async () => {
    await indexed({
      th: { title: "ห้องสมุดเปิดกี่โมง", content: "<p>ห้องสมุดเปิด 8 โมง</p>", status: "PUBLISHED" },
      en: { title: "Library opening hours", content: "<p>The library opens at 8.</p>", status: "PUBLISHED" },
    });
    await indexed({ th: { title: "ห้องสมุดคณะ", content: "<p>ห้องสมุดของคณะ</p>", status: "PUBLISHED" } });

    const result = await searchArticles({ query: "ห้องสมุด", locale: "en" });
    expect(result.hits.map((hit) => [hit.title, hit.contentLocale]).sort()).toEqual([
      ["Library opening hours", "en"],
      ["ห้องสมุดคณะ", "th"],
    ]);
  });

  it("leaves out drafts and the articles of a hidden category", async () => {
    const hidden = await category("hidden", "ซ่อน", undefined, false);
    await indexed({ th: { title: "รหัสผ่านทั่วไป", content: "<p>รหัสผ่าน</p>", status: "PUBLISHED" } });
    await indexed({ th: { title: "รหัสผ่านร่าง", content: "<p>รหัสผ่าน</p>" } });
    await indexed({ categoryId: hidden, th: { title: "รหัสผ่านซ่อน", content: "<p>รหัสผ่าน</p>", status: "PUBLISHED" } });
    expect(titles(await searchArticles({ query: "รหัสผ่าน", locale: "th" }))).toEqual(["รหัสผ่านทั่วไป"]);
  });

  it("logs the query, its language and the number of results, and nothing about the person", async () => {
    await indexed({ th: { title: "รหัสผ่าน", content: "<p>x</p>", status: "PUBLISHED" } });
    await searchArticles({ query: "  รหัสผ่าน ", locale: "th" });
    expect(await prisma.searchLog.findMany({ select: { query: true, locale: true, resultCount: true } })).toEqual([
      { query: "รหัสผ่าน", locale: "th", resultCount: 1 },
    ]);
    const columns = await prisma.$queryRaw<Array<{ column_name: string }>>`
      SELECT column_name FROM information_schema.columns WHERE table_name = 'search_logs' ORDER BY column_name`;
    expect(columns.map((c) => c.column_name)).toEqual(["created_at", "id", "locale", "query", "result_count", "updated_at"]);
  });

  it("refuses a query shorter than 2 or longer than 200 characters", async () => {
    await expect(searchArticles({ query: " ก ", locale: "th" })).rejects.toMatchObject({ code: "QUERY_INVALID", statusCode: 422 });
    await expect(searchArticles({ query: "ก".repeat(201), locale: "th" })).rejects.toMatchObject({ code: "QUERY_INVALID" });
  });
});

describe("searchKnowledge (spec §8, for the chatbot)", () => {
  it("returns the best chunks by meaning with article, title, slug, language and score", async () => {
    const { id, th } = await indexed({ th: { title: "บัญชีผู้ใช้", content: "<h2>ลืมรหัสผ่าน</h2><p>กดลิงก์</p><h2>ติดต่อ</h2><p>โทร</p>", status: "PUBLISHED" } });
    const slug = (await prisma.articleTranslation.findUniqueOrThrow({ where: { id: th } })).slug;
    const chunks = await searchKnowledge({ query: "password", locale: "th" });
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({ articleId: id, translationId: th, locale: "th", title: "บัญชีผู้ใช้", slug, chunkText: "บัญชีผู้ใช้ › ลืมรหัสผ่าน\nกดลิงก์" });
    expect(chunks[0].score).toBeCloseTo(1);
  });

  it("throws when the query cannot be embedded: the caller decides", async () => {
    state.failing = true;
    await expect(searchKnowledge({ query: "password", locale: "th" })).rejects.toThrow("embedding service is down");
  });
});
