import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { updateArticle, updateArticleInput } from "@/features/articles/server";
import { indexTranslation, markIndexFailed } from "@/features/search/_internal/index.service";
import { enqueueIndexJobs, rebuildIndex, startIndexWorker, sweepPendingIndex } from "@/features/search/_internal/index-queue";
import { setAiProviderForTests } from "@/shared/lib/ai/provider";
import { prisma } from "@/shared/lib/infra/prisma";
import { runShutdownHooks } from "@/shared/lib/infra/shutdown";
import { resetContent } from "./content-helpers";
import { article, axisProvider, category, clearIndexQueue, queuedTranslationIds, staffUser } from "./search-helpers";

const { provider, state } = axisProvider([/รหัสผ่าน/]);
const CONTENT = "<h2>ลืมรหัสผ่าน</h2><p>กดลิงก์ลืมรหัสผ่านที่หน้าเข้าสู่ระบบ</p><h2>ติดต่อ</h2><p>โทร 02-000-0000</p>";
let userId: string;

beforeAll(async () => {
  setAiProviderForTests(provider);
  await clearIndexQueue();
});

beforeEach(async () => {
  await resetContent();
  state.embedded.length = 0;
  state.failing = false;
  state.onEmbed = null;
  userId = await staffUser();
});

afterAll(async () => {
  setAiProviderForTests(null);
  await clearIndexQueue();
  await runShutdownHooks(10_000);
  await prisma.$disconnect();
});

const chunks = (translationId: string) =>
  prisma.$queryRaw<Array<{ chunk_index: number; chunk_text: string }>>`
    SELECT chunk_index, chunk_text FROM article_chunks WHERE translation_id = ${translationId}::uuid ORDER BY chunk_index`;
// A JS Date, not now(): Prisma's pg adapter sends dates as UTC wall-clock text, so a Postgres whose TimeZone is not
// UTC stores them shifted. Raw now() would not be shifted, and the comparison with Prisma's own dates would be off.
const sixMinutesAgo = () => new Date(Date.now() - 6 * 60_000);
const translation = (id: string) => prisma.articleTranslation.findUniqueOrThrow({ where: { id } });

async function publishedThai(content = CONTENT) {
  const categoryId = await category("account", "บัญชีผู้ใช้", "Accounts");
  return article(userId, { categoryId, th: { title: "การใช้บัญชี", content, status: "PUBLISHED" } });
}

describe("indexTranslation (spec §8)", () => {
  it("writes one chunk per section, headed by category, title and heading, and marks the translation READY", async () => {
    const { th } = await publishedThai();
    expect(await indexTranslation(th)).toEqual({ status: "indexed", chunks: 2, embedded: 2 });
    expect((await chunks(th)).map((c) => c.chunk_text)).toEqual([
      "บัญชีผู้ใช้ › การใช้บัญชี › ลืมรหัสผ่าน\nกดลิงก์ลืมรหัสผ่านที่หน้าเข้าสู่ระบบ",
      "บัญชีผู้ใช้ › การใช้บัญชี › ติดต่อ\nโทร 02-000-0000",
    ]);
    const row = await translation(th);
    expect(row.indexStatus).toBe("READY");
    expect(row.indexError).toBeNull();
    expect(row.indexedAt).toBeInstanceOf(Date);
  });

  it("names the category in the translation's own language", async () => {
    const categoryId = await category("account", "บัญชีผู้ใช้", "Accounts");
    const { en } = await article(userId, {
      categoryId,
      th: { title: "บัญชี", content: "<p>ไทย</p>", status: "PUBLISHED" },
      en: { title: "Account", content: "<p>English</p>", status: "PUBLISHED" },
    });
    await indexTranslation(en!);
    expect((await chunks(en!)).map((c) => c.chunk_text)).toEqual(["Accounts › Account\nEnglish"]);
  });

  it("embeds nothing again when nothing changed, and only the changed section when one did", async () => {
    const { id, th } = await publishedThai();
    await indexTranslation(th);
    // The admin form sends both languages on every save: the same content comes back PENDING.
    await updateArticle(userId, id, updateArticleInput.parse({ th: { title: "การใช้บัญชี", content: CONTENT } }));
    expect(await indexTranslation(th)).toEqual({ status: "indexed", chunks: 2, embedded: 0 });

    await updateArticle(userId, id, updateArticleInput.parse({ th: { title: "การใช้บัญชี", content: CONTENT.replace("02-000-0000", "02-111-1111") } }));
    state.embedded.length = 0;
    expect(await indexTranslation(th)).toEqual({ status: "indexed", chunks: 2, embedded: 1 });
    expect(state.embedded).toEqual(["บัญชีผู้ใช้ › การใช้บัญชี › ติดต่อ\nโทร 02-111-1111"]);
  });

  it("skips a draft and a translation that does not exist", async () => {
    const { th } = await article(userId, { th: { title: "ร่าง", content: "<p>x</p>" } });
    expect(await indexTranslation(th)).toEqual({ status: "skipped" });
    expect(await chunks(th)).toEqual([]);
    expect(await indexTranslation(randomUUID())).toEqual({ status: "skipped" });
  });

  it("writes nothing when the translation changed while its chunks were embedded, and indexes it on the next run", async () => {
    const { id, th } = await publishedThai();
    state.onEmbed = async () => {
      state.onEmbed = null;
      await updateArticle(userId, id, updateArticleInput.parse({ th: { title: "ชื่อใหม่", content: CONTENT } }));
    };
    expect(await indexTranslation(th)).toEqual({ status: "stale" });
    expect(await chunks(th)).toEqual([]);
    expect((await translation(th)).indexStatus).toBe("PENDING");
    expect(await indexTranslation(th)).toMatchObject({ status: "indexed" });
    expect((await chunks(th))[0].chunk_text.startsWith("บัญชีผู้ใช้ › ชื่อใหม่")).toBe(true);
  });

  it("marks a PENDING translation FAILED with the error and keeps its old chunks", async () => {
    const { id, th } = await publishedThai();
    await indexTranslation(th);
    await updateArticle(userId, id, updateArticleInput.parse({ th: { title: "การใช้บัญชี", content: `${CONTENT}<p>เพิ่ม</p>` } }));
    state.failing = true;
    await expect(indexTranslation(th)).rejects.toThrow("embedding service is down");
    await markIndexFailed(th, new Error("embedding service is down"));
    const row = await translation(th);
    expect(row.indexStatus).toBe("FAILED");
    expect(row.indexError).toBe("embedding service is down");
    expect(await chunks(th)).toHaveLength(2);
  });

  it("does not mark a READY translation FAILED", async () => {
    const { th } = await publishedThai();
    await indexTranslation(th);
    await markIndexFailed(th, new Error("late failure"));
    expect((await translation(th)).indexStatus).toBe("READY");
  });
});

describe("the index queue (spec §7)", () => {
  it("the sweep queues each translation PUBLISHED and PENDING for over five minutes, once", async () => {
    await clearIndexQueue();
    const old = await publishedThai();
    await article(userId, { th: { title: "ใหม่", content: "<p>y</p>", status: "PUBLISHED" } });
    await prisma.$executeRaw`UPDATE article_translations SET updated_at = ${sixMinutesAgo()} WHERE id = ${old.th}::uuid`;
    expect(await sweepPendingIndex()).toBe(1);
    expect(await sweepPendingIndex()).toBe(0);
    expect(await queuedTranslationIds()).toEqual([old.th]);
    await clearIndexQueue();
  });

  it("rebuildIndex deletes every chunk, sets every published translation PENDING and queues it", async () => {
    await clearIndexQueue();
    const { th } = await publishedThai();
    await indexTranslation(th);
    const draft = await article(userId, { th: { title: "ร่าง", content: "<p>x</p>" } });
    expect(await rebuildIndex()).toBe(1);
    expect(await chunks(th)).toEqual([]);
    expect((await translation(th)).indexStatus).toBe("PENDING");
    expect((await translation(draft.th)).indexStatus).toBe("NONE");
    expect(await queuedTranslationIds()).toEqual([th]);
    // updated_at stayed old, so the sweep sees it as overdue, but finds its job already waiting
    await prisma.$executeRaw`UPDATE article_translations SET updated_at = ${sixMinutesAgo()} WHERE id = ${th}::uuid`;
    expect(await sweepPendingIndex()).toBe(0);
    expect(await queuedTranslationIds()).toEqual([th]);
    await clearIndexQueue();
  });

  it("the worker indexes a queued translation", async () => {
    startIndexWorker();
    const { th } = await publishedThai();
    await enqueueIndexJobs([th]);
    await vi.waitFor(async () => expect((await translation(th)).indexStatus).toBe("READY"), { timeout: 15_000, interval: 200 });
  });
});
