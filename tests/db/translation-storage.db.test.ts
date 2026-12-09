import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { loadDraftSource, saveEnglishDraft, StaleSourceError } from "@/features/articles/draft";
import { getArticle, updateArticle, updateArticleInput } from "@/features/articles/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { resetContent } from "./content-helpers";
import { article, staffUser } from "./search-helpers";

const THAI = { title: "ลงทะเบียนเรียน", excerpt: "สรุปขั้นตอน", content: "<h2>ขั้นตอน</h2><p>เข้าระบบ <strong>reg</strong></p>" };
const DRAFT = {
  title: "Course registration",
  excerpt: "Steps in short",
  content: '<h2>Steps</h2><p onclick="x()">Sign in to <strong>reg</strong><script>alert(1)</script></p>',
};
let userId: string;

beforeEach(async () => {
  await resetContent();
  userId = await staffUser();
});

afterAll(async () => {
  await prisma.$disconnect();
});

const row = (articleId: string, locale: "th" | "en") => prisma.articleTranslation.findUnique({ where: { articleId_locale: { articleId, locale } } });
const edit = (articleId: string, raw: Record<string, unknown>) => updateArticle(userId, articleId, updateArticleInput.parse(raw));

/** Saves DRAFT for the article the way the job does: with the Thai text and the English version it has just read. */
async function draftFor(articleId: string) {
  const source = (await loadDraftSource(articleId))!;
  return saveEnglishDraft({ articleId, source: source.th, enVersion: source.en?.version ?? null, draft: DRAFT });
}

describe("loadDraftSource", () => {
  it("reads the Thai text and the state of English, and null for an unknown article", async () => {
    expect(await loadDraftSource(randomUUID())).toBeNull();
    expect(await loadDraftSource("not-a-uuid")).toBeNull();

    const both = await article(userId, { th: THAI, en: { title: "Old", content: "<p>old</p>" } });
    expect(await loadDraftSource(both.id)).toEqual({
      th: { ...THAI, hasText: true },
      en: { status: "DRAFT", aiDrafted: false, version: (await row(both.id, "en"))!.updatedAt.toISOString() },
    });

    const empty = await article(userId, { th: { title: "ว่าง", content: "<p></p>" } });
    expect(await loadDraftSource(empty.id)).toMatchObject({ th: { hasText: false }, en: null });
  });
});

describe("saveEnglishDraft (spec §6 step 4)", () => {
  it("creates the English translation as a sanitized DRAFT marked aiDrafted, and leaves Thai and the index alone", async () => {
    const a = await article(userId, { th: { ...THAI, status: "PUBLISHED" } });
    const thaiBefore = await row(a.id, "th");

    const result = await draftFor(a.id);
    const en = (await row(a.id, "en"))!;
    expect(result).toEqual({ status: "drafted", translationId: en.id });
    expect(en).toMatchObject({
      title: "Course registration",
      excerpt: "Steps in short",
      content: "<h2>Steps</h2><p>Sign in to <strong>reg</strong></p>",
      contentText: "Steps Sign in to reg",
      status: "DRAFT",
      aiDrafted: true,
      indexStatus: "NONE",
      publishedAt: null,
      updatedById: null,
    });
    expect(en.slug).toMatch(/^course-registration-[a-z0-9]+$/);
    expect(await row(a.id, "th")).toEqual(thaiBefore);
    expect(await prisma.articleChunk.count()).toBe(0);
  });

  it("overwrites the English the person confirmed, keeping its slug and first publication time", async () => {
    const a = await article(userId, {
      th: { ...THAI, status: "PUBLISHED" },
      en: { title: "Old", content: "<p>old</p>", status: "PUBLISHED" },
    });
    await edit(a.id, { en: { title: "Old", content: "<p>old</p>", status: "DRAFT" } });
    const before = (await row(a.id, "en"))!;
    expect(before.publishedAt).not.toBeNull();

    expect(await draftFor(a.id)).toEqual({ status: "drafted", translationId: before.id });
    expect(await row(a.id, "en")).toMatchObject({
      title: "Course registration",
      slug: before.slug,
      publishedAt: before.publishedAt,
      status: "DRAFT",
      aiDrafted: true,
      updatedById: before.updatedById,
    });
  });

  it("never writes a published English", async () => {
    const a = await article(userId, {
      th: { ...THAI, status: "PUBLISHED" },
      en: { title: "Live", content: "<p>live</p>", status: "PUBLISHED" },
    });
    const before = await row(a.id, "en");
    expect(await draftFor(a.id)).toEqual({ status: "skipped", reason: "EN_PUBLISHED" });
    expect(await row(a.id, "en")).toEqual(before);
  });

  it("writes nothing when a person saved English after the request, but replaces an unreviewed AI draft", async () => {
    const a = await article(userId, { th: THAI, en: { title: "Old", content: "<p>old</p>" } });
    const source = (await loadDraftSource(a.id))!;
    await edit(a.id, { en: { title: "By a person", content: "<p>mine</p>" } });
    expect(await saveEnglishDraft({ articleId: a.id, source: source.th, enVersion: source.en!.version, draft: DRAFT })).toEqual({
      status: "skipped",
      reason: "EN_CHANGED",
    });
    expect(await row(a.id, "en")).toMatchObject({ title: "By a person", aiDrafted: false });

    const b = await article(userId, { th: THAI });
    await draftFor(b.id);
    const again = await saveEnglishDraft({ articleId: b.id, source: THAI, enVersion: null, draft: { ...DRAFT, title: "Second draft" } });
    expect(again.status).toBe("drafted");
    expect(await row(b.id, "en")).toMatchObject({ title: "Second draft", aiDrafted: true });
  });

  it("does not create English again when a person deleted it after the request", async () => {
    const a = await article(userId, { th: THAI, en: { title: "Old", content: "<p>old</p>" } });
    const source = (await loadDraftSource(a.id))!;
    await edit(a.id, { en: null });
    expect(await saveEnglishDraft({ articleId: a.id, source: source.th, enVersion: source.en!.version, draft: DRAFT })).toEqual({
      status: "skipped",
      reason: "EN_CHANGED",
    });
    expect(await row(a.id, "en")).toBeNull();
  });

  it("answers NOT_FOUND for an article that is gone, and throws when the Thai text changed meanwhile", async () => {
    expect(await saveEnglishDraft({ articleId: randomUUID(), source: THAI, enVersion: null, draft: DRAFT })).toEqual({
      status: "skipped",
      reason: "NOT_FOUND",
    });

    const a = await article(userId, { th: THAI });
    const source = (await loadDraftSource(a.id))!;
    await edit(a.id, { th: { ...THAI, content: "<p>แก้แล้ว</p>" } });
    await expect(saveEnglishDraft({ articleId: a.id, source: source.th, enVersion: null, draft: DRAFT })).rejects.toBeInstanceOf(StaleSourceError);
    expect(await row(a.id, "en")).toBeNull();
  });
});

describe("reviewing an AI draft (spec §6 step 5)", () => {
  it("shows aiDrafted to the form, refuses to publish it, and publishes after a staff save", async () => {
    const a = await article(userId, { th: { ...THAI, status: "PUBLISHED" } });
    await draftFor(a.id);
    expect((await getArticle(a.id)).en).toMatchObject({ aiDrafted: true, status: "DRAFT" });
    expect((await getArticle(a.id)).th.aiDrafted).toBe(false);

    await expect(edit(a.id, { en: { title: "Reviewed", content: "<p>ok</p>", status: "PUBLISHED" } })).rejects.toMatchObject({
      code: "AI_DRAFT_NEEDS_REVIEW",
      statusCode: 422,
    });
    expect(await row(a.id, "en")).toMatchObject({ title: "Course registration", status: "DRAFT", aiDrafted: true });

    const reviewed = await edit(a.id, { en: { title: "Reviewed", content: "<p>ok</p>" } });
    expect(reviewed.article.en).toMatchObject({ title: "Reviewed", status: "DRAFT", aiDrafted: false });
    expect(reviewed.toIndex).toEqual([]);

    const published = await edit(a.id, { en: { title: "Reviewed", content: "<p>ok</p>", status: "PUBLISHED" } });
    expect(published.article.en).toMatchObject({ status: "PUBLISHED", aiDrafted: false });
    expect(published.toIndex).toEqual([(await row(a.id, "en"))!.id]);
  });
});
