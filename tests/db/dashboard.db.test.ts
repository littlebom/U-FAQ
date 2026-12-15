import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { countAiDrafts, getDashboard } from "@/features/dashboard/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { resetContent } from "./content-helpers";
import { article, category, staffUser } from "./search-helpers";

/** 10:00 on 10 December 2026 in Bangkok. */
const NOW = new Date("2026-12-10T03:00:00.000Z");

beforeEach(async () => {
  await resetContent();
  await prisma.$executeRawUnsafe(`TRUNCATE "ai_usage"`);
});

afterAll(async () => {
  await prisma.$disconnect();
});

const setIndex = (translationId: string, status: "READY" | "FAILED" | "NONE") =>
  prisma.$executeRawUnsafe(`UPDATE article_translations SET index_status = '${status}' WHERE id = $1::uuid`, translationId);
const touch = (translationId: string, at: string) =>
  prisma.$executeRawUnsafe(`UPDATE article_translations SET updated_at = $2::timestamptz, published_at = CASE WHEN published_at IS NULL THEN NULL ELSE $2::timestamptz END WHERE id = $1::uuid`, translationId, at);
const usage = (feature: "EMBED_DOCUMENT" | "EMBED_QUERY" | "TRANSLATE", at: string, tokens = 0) =>
  prisma.aiUsage.create({ data: { feature, model: "test", inputTokens: tokens, outputTokens: 0, createdAt: new Date(at) } });

describe("getDashboard on an empty database", () => {
  it("answers zeros, empty lists and 30 empty days", async () => {
    const data = await getDashboard({ includeUsers: true, now: NOW });
    expect(data.generatedAt).toBe(NOW.toISOString());
    expect(data.articles).toEqual({ total: 0, published: 0, draft: 0, views: 0 });
    expect(data.translations).toEqual({ publishedTh: 0, publishedEn: 0, aiDrafts: 0 });
    expect(data.categories).toEqual({ total: 0, active: 0 });
    expect(data.index).toEqual({ READY: 0, PENDING: 0, FAILED: 0, NONE: 0 });
    expect(data.needs).toEqual({ total: 0, counts: { noEnglish: 0, aiDraft: 0, indexFailed: 0 }, items: [] });
    expect(data.topViewed).toEqual([]);
    expect(data.recent).toEqual([]);
    expect(data.usage.days).toHaveLength(30);
    expect(data.usage.totals.allCalls).toBe(0);
    expect(data.users).toEqual({ active: { USER: 0, STAFF: 0, SUPERVISOR: 0, ADMIN: 0 }, closed: 0 });
    expect(await countAiDrafts()).toBe(0);
  });
});

describe("getDashboard with content", () => {
  /**
   * Four articles by "Staff":
   *  A (category การเงิน): Thai and English published, English index FAILED, 12 views.
   *  B (category การเงิน): Thai published, no English, 3 views.
   *  C (no category): Thai published, English an AI draft.
   *  D (no category): Thai draft.
   */
  async function seed() {
    const userId = await staffUser();
    const money = await category("money", "การเงิน", "Finance");
    await category("hidden", "ซ่อน", undefined, false);
    const a = await article(userId, {
      categoryId: money,
      th: { title: "ค่าเทอม", content: "<p>ก</p>", status: "PUBLISHED" },
      en: { title: "Tuition", content: "<p>a</p>", status: "PUBLISHED" },
    });
    const b = await article(userId, { categoryId: money, th: { title: "ทุนการศึกษา", content: "<p>ข</p>", status: "PUBLISHED" } });
    const c = await article(userId, {
      th: { title: "หอพัก", content: "<p>ค</p>", status: "PUBLISHED" },
      en: { title: "[fake] หอพัก", content: "<p>c</p>" },
    });
    const d = await article(userId, { th: { title: "ร่างอยู่", content: "<p>ง</p>" } });

    await prisma.articleTranslation.update({ where: { id: c.en! }, data: { aiDrafted: true } });
    await prisma.article.update({ where: { id: a.id }, data: { viewCount: 12 } });
    await prisma.article.update({ where: { id: b.id }, data: { viewCount: 3 } });
    await setIndex(a.th, "READY");
    await setIndex(a.en!, "FAILED");
    await setIndex(b.th, "READY");
    // Times last, so nothing above moves them: D oldest, then A, B, and C's AI draft newest.
    await touch(d.th, "2026-12-06T02:00:00.000Z");
    await touch(a.th, "2026-12-07T02:00:00.000Z");
    await touch(a.en!, "2026-12-08T02:00:00.000Z");
    await touch(b.th, "2026-12-09T02:00:00.000Z");
    await touch(c.th, "2026-12-09T03:00:00.000Z");
    await touch(c.en!, "2026-12-10T01:00:00.000Z");
    return { a, b, c, d };
  }

  it("counts articles, translations, categories, views and index states", async () => {
    await seed();
    const data = await getDashboard({ includeUsers: false, now: NOW });
    expect(data.articles).toEqual({ total: 4, published: 3, draft: 1, views: 15 });
    expect(data.translations).toEqual({ publishedTh: 3, publishedEn: 1, aiDrafts: 1 });
    expect(data.categories).toEqual({ total: 2, active: 1 });
    // A's Thai and B's Thai are READY, A's English FAILED, C's Thai still PENDING from its save.
    expect(data.index).toEqual({ READY: 2, PENDING: 1, FAILED: 1, NONE: 0 });
    expect(data.users).toBeNull();
    expect(await countAiDrafts()).toBe(1);
  });

  it("lists what needs action, newest first, with the real counts", async () => {
    const { a, b, c } = await seed();
    const { needs } = await getDashboard({ includeUsers: false, now: NOW });
    expect(needs.counts).toEqual({ noEnglish: 1, aiDraft: 1, indexFailed: 1 });
    expect(needs.total).toBe(3);
    expect(needs.items).toEqual([
      { kind: "aiDraft", articleId: c.id, title: "หอพัก", categoryName: null, locale: "en", at: "2026-12-10T01:00:00.000Z" },
      { kind: "noEnglish", articleId: b.id, title: "ทุนการศึกษา", categoryName: "การเงิน", locale: null, at: "2026-12-09T02:00:00.000Z" },
      { kind: "indexFailed", articleId: a.id, title: "ค่าเทอม", categoryName: "การเงิน", locale: "en", at: "2026-12-08T02:00:00.000Z" },
    ]);
  });

  it("counts a failed index per article, and an article in two groups once in the total", async () => {
    const { a, b } = await seed();
    // A: Thai fails too, so both of its texts are FAILED. B (Thai only): its Thai fails, so B is in two groups.
    await setIndex(a.th, "FAILED");
    await setIndex(b.th, "FAILED");
    const { needs, index } = await getDashboard({ includeUsers: false, now: NOW });
    expect(index.FAILED).toBe(3); // translations: the index card and the retry button
    expect(needs.counts).toEqual({ noEnglish: 1, aiDraft: 1, indexFailed: 2 }); // articles
    expect(needs.total).toBe(3); // A, B and C, each once
    expect(needs.items.filter((item) => item.kind === "indexFailed").map((item) => [item.articleId, item.locale])).toEqual([
      [b.id, "th"],
      [a.id, "both"],
    ]);
  });

  it("keeps the counts whole when a kind has more rows than the list shows", async () => {
    const userId = await staffUser();
    for (let n = 0; n < 8; n++) {
      await article(userId, { th: { title: `ไทยล้วน ${n}`, content: "<p>ก</p>", status: "PUBLISHED" } });
    }
    const { needs } = await getDashboard({ includeUsers: false, now: NOW });
    expect(needs.counts.noEnglish).toBe(8);
    expect(needs.items).toHaveLength(6);
  });

  it("ranks the most viewed articles and leaves out those nobody has opened", async () => {
    const { a, b } = await seed();
    const { topViewed } = await getDashboard({ includeUsers: false, now: NOW });
    expect(topViewed).toEqual([
      { articleId: a.id, title: "ค่าเทอม", categoryName: "การเงิน", views: 12 },
      { articleId: b.id, title: "ทุนการศึกษา", categoryName: "การเงิน", views: 3 },
    ]);
  });

  it("lists the last edit of each article once, with the editor's name, and no name for an AI draft", async () => {
    const { a, b, c, d } = await seed();
    const { recent } = await getDashboard({ includeUsers: false, now: NOW });
    expect(recent).toEqual([
      { articleId: c.id, title: "หอพัก", categoryName: null, locales: ["th", "en"], editorName: null, byAi: true, updatedAt: "2026-12-10T01:00:00.000Z" },
      { articleId: b.id, title: "ทุนการศึกษา", categoryName: "การเงิน", locales: ["th"], editorName: "Staff", byAi: false, updatedAt: "2026-12-09T02:00:00.000Z" },
      { articleId: a.id, title: "ค่าเทอม", categoryName: "การเงิน", locales: ["th", "en"], editorName: "Staff", byAi: false, updatedAt: "2026-12-08T02:00:00.000Z" },
      { articleId: d.id, title: "ร่างอยู่", categoryName: null, locales: ["th"], editorName: "Staff", byAi: false, updatedAt: "2026-12-06T02:00:00.000Z" },
    ]);
  });

  it("shows no editor once the account is deleted", async () => {
    const { b } = await seed();
    await prisma.user.deleteMany({});
    const { recent } = await getDashboard({ includeUsers: false, now: NOW });
    expect(recent.find((row) => row.articleId === b.id)).toMatchObject({ editorName: null, byAi: false });
  });
});

describe("AI usage (the day is a Bangkok day)", () => {
  it("puts a call in the Bangkok day it happened on and adds calls and tokens per feature", async () => {
    await usage("EMBED_QUERY", "2026-12-09T16:59:00.000Z"); // 23:59 on 9 December in Bangkok
    await usage("EMBED_QUERY", "2026-12-09T17:01:00.000Z"); // 00:01 on 10 December in Bangkok
    await usage("TRANSLATE", "2026-12-10T02:00:00.000Z", 700);
    await usage("TRANSLATE", "2026-12-10T02:30:00.000Z", 300);
    await usage("EMBED_DOCUMENT", "2026-11-10T17:00:00.000Z"); // the first instant of the window: 00:00 on 11 November
    await usage("EMBED_DOCUMENT", "2026-11-10T16:59:59.000Z"); // one second before the window
    await usage("EMBED_DOCUMENT", "2026-12-10T17:00:00.000Z"); // tomorrow in Bangkok

    const { usage: result } = await getDashboard({ includeUsers: false, now: NOW });
    const byDay = new Map(result.days.map((day) => [day.day, day]));
    expect(result.days[0].day).toBe("2026-11-11");
    expect(result.days[29].day).toBe("2026-12-10");
    expect(byDay.get("2026-11-11")!.calls).toEqual({ EMBED_DOCUMENT: 1, EMBED_QUERY: 0, TRANSLATE: 0, CHAT: 0 });
    expect(byDay.get("2026-12-09")!.calls).toEqual({ EMBED_DOCUMENT: 0, EMBED_QUERY: 1, TRANSLATE: 0, CHAT: 0 });
    expect(byDay.get("2026-12-10")!.calls).toEqual({ EMBED_DOCUMENT: 0, EMBED_QUERY: 1, TRANSLATE: 2, CHAT: 0 });
    expect(byDay.get("2026-12-10")!.tokens.TRANSLATE).toBe(1000);
    expect(result.totals).toEqual({
      calls: { EMBED_DOCUMENT: 1, EMBED_QUERY: 2, TRANSLATE: 2, CHAT: 0 },
      tokens: { EMBED_DOCUMENT: 0, EMBED_QUERY: 0, TRANSLATE: 1000, CHAT: 0 },
      allCalls: 5,
      allTokens: 1000,
    });
  });
});

describe("users (ADMIN only)", () => {
  it("counts active accounts per role and closed accounts, only when asked", async () => {
    await prisma.user.createMany({
      data: [
        { name: "A1", email: "a1@example.com", role: "ADMIN" },
        { name: "S1", email: "s1@example.com", role: "STAFF" },
        { name: "S2", email: "s2@example.com", role: "STAFF" },
        { name: "S3", email: "s3@example.com", role: "STAFF", isActive: false },
        { name: "U1", email: "u1@example.com", role: "USER" },
        { name: "U2", email: "u2@example.com", role: "USER", isActive: false },
      ],
    });
    expect((await getDashboard({ includeUsers: true, now: NOW })).users).toEqual({ active: { USER: 1, STAFF: 2, SUPERVISOR: 0, ADMIN: 1 }, closed: 2 });
    expect((await getDashboard({ includeUsers: false, now: NOW })).users).toBeNull();
  });
});
