import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { updateArticle, updateArticleInput } from "@/features/articles/server";
import { runDraftJob } from "@/features/translation/_internal/draft-job";
import { getTranslationDraftStatus, requestTranslationDraft } from "@/features/translation/_internal/draft-request";
import { TranslationError } from "@/features/translation/_internal/translate";
import { draftJobId, draftJobStatus, enqueueDraftJob, startTranslateWorker, translateQueue } from "@/features/translation/_internal/translate-queue";
import { setAiProviderForTests } from "@/shared/lib/ai/provider";
import { prisma } from "@/shared/lib/infra/prisma";
import { runShutdownHooks } from "@/shared/lib/infra/shutdown";
import { resetContent } from "./content-helpers";
import { article, clearIndexQueue, queuedTranslationIds, staffUser } from "./search-helpers";
import { clearTranslateQueue, translatorProvider, until } from "./translation-helpers";

const { provider, state } = translatorProvider();
const THAI = { title: "ลงทะเบียนเรียน", excerpt: "สรุปขั้นตอน", content: "<h2>ขั้นตอน</h2><p>เข้าระบบ <strong>reg</strong></p>" };
let userId: string;

beforeAll(async () => {
  setAiProviderForTests(provider);
  await clearTranslateQueue();
  await clearIndexQueue();
  startTranslateWorker();
});

beforeEach(async () => {
  await resetContent();
  await prisma.$executeRawUnsafe(`TRUNCATE "ai_usage"`);
  state.calls.length = 0;
  state.failing = false;
  state.hold = null;
  state.reply = null;
  userId = await staffUser();
});

afterAll(async () => {
  setAiProviderForTests(null);
  await runShutdownHooks(10_000);
  await clearTranslateQueue();
  await clearIndexQueue();
  await prisma.$disconnect();
});

const en = (articleId: string) => prisma.articleTranslation.findUnique({ where: { articleId_locale: { articleId, locale: "en" } } });
const edit = (articleId: string, raw: Record<string, unknown>) => updateArticle(userId, articleId, updateArticleInput.parse(raw));
const finished = (articleId: string) => until(() => draftJobStatus(articleId), (status) => status.state !== "running");
const waitingJobs = async () => (await translateQueue.queue()!.getJobs(["waiting", "delayed", "prioritized", "active"])).length;

describe("runDraftJob (spec §6 steps 3–4)", () => {
  it("translates the title, the excerpt and the HTML into an English draft, counts the calls, and indexes nothing", async () => {
    const a = await article(userId, { th: { ...THAI, status: "PUBLISHED" } });
    expect(await runDraftJob({ articleId: a.id, enVersion: null })).toEqual({ status: "drafted" });

    expect(await en(a.id)).toMatchObject({
      title: "[en] ลงทะเบียนเรียน",
      excerpt: "[en] สรุปขั้นตอน",
      content: "[en] <h2>ขั้นตอน</h2><p>เข้าระบบ <strong>reg</strong></p>",
      status: "DRAFT",
      aiDrafted: true,
      indexStatus: "NONE",
    });
    expect(state.calls.map((call) => call.prompt)).toEqual([THAI.title, THAI.excerpt, THAI.content]);
    expect(await prisma.aiUsage.count({ where: { feature: "TRANSLATE", model: "translator-test" } })).toBe(3);
    // Spec §8: only a published translation is indexed.
    expect(await queuedTranslationIds()).toEqual([]);
    expect(await prisma.articleChunk.count()).toBe(0);
  });

  it("leaves the existing English untouched when the model fails or answers with other markup (spec §10)", async () => {
    const a = await article(userId, { th: THAI, en: { title: "Old", content: "<p>old</p>" } });
    const before = (await en(a.id))!;
    const job = { articleId: a.id, enVersion: before.updatedAt.toISOString() };

    state.failing = true;
    await expect(runDraftJob(job)).rejects.toThrow("the model is down");
    expect(await en(a.id)).toEqual(before);

    state.failing = false;
    state.reply = (prompt) => (prompt.startsWith("<") ? "<p>one paragraph only</p>" : `[en] ${prompt}`);
    await expect(runDraftJob(job)).rejects.toBeInstanceOf(TranslationError);
    expect(await en(a.id)).toEqual(before);
  });

  it("skips, without calling the model, what must not be drafted", async () => {
    expect(await runDraftJob({ articleId: randomUUID(), enVersion: null })).toEqual({ status: "skipped", reason: "NOT_FOUND" });

    const empty = await article(userId, { th: { title: "ว่าง", content: "<p></p>" } });
    expect(await runDraftJob({ articleId: empty.id, enVersion: null })).toEqual({ status: "skipped", reason: "TH_EMPTY" });

    const live = await article(userId, { th: { ...THAI, status: "PUBLISHED" }, en: { title: "Live", content: "<p>live</p>", status: "PUBLISHED" } });
    expect(await runDraftJob({ articleId: live.id, enVersion: null })).toEqual({ status: "skipped", reason: "EN_PUBLISHED" });

    const edited = await article(userId, { th: THAI, en: { title: "Mine", content: "<p>mine</p>" } });
    expect(await runDraftJob({ articleId: edited.id, enVersion: "2020-01-01T00:00:00.000Z" })).toEqual({ status: "skipped", reason: "EN_CHANGED" });

    expect(state.calls).toHaveLength(0);
  });
});

describe("requestTranslationDraft (spec §6 steps 1–2)", () => {
  it("refuses an unknown article, a Thai text without content, a published English, and an unconfirmed overwrite", async () => {
    await expect(requestTranslationDraft(randomUUID(), { overwrite: false })).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 });
    await expect(getTranslationDraftStatus("not-a-uuid")).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 });

    const empty = await article(userId, { th: { title: "ว่าง", content: "<p></p>" } });
    await expect(requestTranslationDraft(empty.id, { overwrite: true })).rejects.toMatchObject({ code: "TH_CONTENT_REQUIRED", statusCode: 422 });

    const live = await article(userId, { th: { ...THAI, status: "PUBLISHED" }, en: { title: "Live", content: "<p>live</p>", status: "PUBLISHED" } });
    await expect(requestTranslationDraft(live.id, { overwrite: true })).rejects.toMatchObject({ code: "EN_PUBLISHED", statusCode: 409 });

    const both = await article(userId, { th: THAI, en: { title: "Old", content: "<p>old</p>" } });
    await expect(requestTranslationDraft(both.id, { overwrite: false })).rejects.toMatchObject({ code: "EN_EXISTS", statusCode: 409 });

    expect(await waitingJobs()).toBe(0);
    expect(state.calls).toHaveLength(0);
  });
});

describe("the translate-draft queue and worker (spec §7)", () => {
  it("runs one job per article: running while it works, done when the draft is written", async () => {
    const a = await article(userId, { th: THAI });
    let release!: () => void;
    state.hold = new Promise<void>((resolve) => {
      release = resolve;
    });

    expect(await getTranslationDraftStatus(a.id)).toEqual({ state: "idle" });
    expect(await requestTranslationDraft(a.id, { overwrite: false })).toEqual({ state: "running" });
    expect(await requestTranslationDraft(a.id, { overwrite: false })).toEqual({ state: "running" });
    expect(await waitingJobs()).toBe(1);
    const job = await translateQueue.queue()!.getJob(draftJobId(a.id));
    expect(job!.data).toEqual({ articleId: a.id, enVersion: null });
    expect(await getTranslationDraftStatus(a.id)).toEqual({ state: "running" });

    state.hold = null;
    release();
    expect(await finished(a.id)).toEqual({ state: "done" });
    expect(await en(a.id)).toMatchObject({ title: "[en] ลงทะเบียนเรียน", aiDrafted: true });
  });

  it("carries the confirmed English version, and reports EN_CHANGED when a person saved English meanwhile", async () => {
    const a = await article(userId, { th: THAI, en: { title: "Old", content: "<p>old</p>" } });
    const version = (await en(a.id))!.updatedAt.toISOString();
    let release!: () => void;
    state.hold = new Promise<void>((resolve) => {
      release = resolve;
    });

    await requestTranslationDraft(a.id, { overwrite: true });
    expect((await translateQueue.queue()!.getJob(draftJobId(a.id)))!.data).toEqual({ articleId: a.id, enVersion: version });
    await until(async () => state.calls.length, (calls) => calls > 0);
    await edit(a.id, { en: { title: "By a person", content: "<p>mine</p>" } });

    state.hold = null;
    release();
    expect(await finished(a.id)).toEqual({ state: "failed", reason: "EN_CHANGED" });
    expect(await en(a.id)).toMatchObject({ title: "By a person", aiDrafted: false });
  });

  it("reports failed after the last attempt, keeps article text out of Redis, and runs again on a new request", async () => {
    const a = await article(userId, { th: THAI });
    state.failing = true;
    expect(await enqueueDraftJob({ articleId: a.id, enVersion: null }, { attempts: 1 })).toBe("queued");
    expect(await finished(a.id)).toEqual({ state: "failed", reason: "MODEL" });
    expect(await en(a.id)).toBeNull();

    const failed = (await translateQueue.queue()!.getJob(draftJobId(a.id)))!;
    expect(failed.failedReason).toBe("Error");
    expect(JSON.stringify([failed.data, failed.stacktrace])).not.toContain("ลงทะเบียน");

    state.failing = false;
    expect(await requestTranslationDraft(a.id, { overwrite: false })).toEqual({ state: "running" });
    expect(await finished(a.id)).toEqual({ state: "done" });
    expect((await en(a.id))!.aiDrafted).toBe(true);
  });
});
