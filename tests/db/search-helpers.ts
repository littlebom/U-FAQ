import { randomUUID } from "node:crypto";
import { createArticle, createArticleInput } from "@/features/articles/server";
import { indexQueue } from "@/features/search/_internal/index-queue";
import { EMBEDDING_DIMENSIONS, type AiProvider } from "@/shared/lib/ai/types";
import { prisma } from "@/shared/lib/infra/prisma";

/** A unit vector along axis `n`. */
export function axis(n: number): number[] {
  return Array.from({ length: EMBEDDING_DIMENSIONS }, (_, i) => (i === n ? 1 : 0));
}

/**
 * A provider for db tests: a text that matches patterns[i] points along axis i (the first match wins), any other text
 * along the last axis. So texts about the same thing have similarity 1 and others 0. `state.embedded` collects every
 * embedded text; `state.failing` makes embed throw; `state.onEmbed` runs before an embed answers.
 */
export function axisProvider(patterns: RegExp[]) {
  const state = { embedded: [] as string[], failing: false, onEmbed: null as null | (() => Promise<void>) };
  const provider: AiProvider = {
    name: "axis-test",
    embeddingModel: "axis-test",
    textModel: "axis-test",
    async embed(texts) {
      if (state.onEmbed) await state.onEmbed();
      if (state.failing) throw new Error("embedding service is down");
      state.embedded.push(...texts);
      return texts.map((text) => {
        const i = patterns.findIndex((pattern) => pattern.test(text));
        return axis(i === -1 ? EMBEDDING_DIMENSIONS - 1 : i);
      });
    },
    async generateText() {
      throw new Error("not used in these tests");
    },
  };
  return { provider, state };
}

export async function staffUser(): Promise<string> {
  const user = await prisma.user.create({ data: { name: "Staff", email: `staff-${randomUUID()}@example.com`, role: "STAFF" } });
  return user.id;
}

export async function category(slug: string, th: string, en?: string, isActive = true): Promise<string> {
  const row = await prisma.category.create({
    data: { slug, isActive, translations: { create: [{ locale: "th", name: th }, ...(en ? [{ locale: "en" as const, name: en }] : [])] } },
  });
  return row.id;
}

/** Creates an article through the service (no index job is queued) and returns its id and its translations' ids. */
export async function article(userId: string, raw: Record<string, unknown>): Promise<{ id: string; th: string; en: string | null }> {
  const { article: saved } = await createArticle(userId, createArticleInput.parse(raw));
  const rows = await prisma.articleTranslation.findMany({ where: { articleId: saved.id }, select: { id: true, locale: true } });
  return { id: saved.id, th: rows.find((r) => r.locale === "th")!.id, en: rows.find((r) => r.locale === "en")?.id ?? null };
}

export async function clearIndexQueue(): Promise<void> {
  await indexQueue.queue()?.obliterate({ force: true });
}

/** The translation ids of the index jobs waiting in Redis, sorted. */
export async function queuedTranslationIds(): Promise<string[]> {
  const queue = indexQueue.queue();
  if (!queue) return [];
  const jobs = await queue.getJobs(["waiting", "delayed", "prioritized", "active"]);
  return jobs.map((job) => job.data.translationId).sort();
}
