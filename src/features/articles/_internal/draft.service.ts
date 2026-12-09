import "server-only";
import { z } from "zod";
import { prisma } from "@/shared/lib/infra/prisma";
import { uniqueSlug } from "./article.service";
import { sanitizeHtml, toPlainText } from "./html";
import { draftBlock, publishFields, type DraftBlock } from "./rules";
import type { ArticleStatus } from "./types";

/** The three text fields of one language. `content` is HTML. */
export interface DraftText {
  title: string;
  excerpt: string | null;
  content: string;
}

/** What a translation draft starts from: the saved Thai text, and the state of English (null: there is none). */
export interface DraftSource {
  th: DraftText & { hasText: boolean };
  en: { status: ArticleStatus; aiDrafted: boolean; version: string } | null;
}

export type DraftWrite = { status: "drafted"; translationId: string } | { status: "skipped"; reason: DraftBlock | "NOT_FOUND" };

/** The Thai text was saved while it was being translated: the draft would be of an old text. The job tries again. */
export class StaleSourceError extends Error {
  constructor() {
    super("the Thai text changed while it was being translated");
    this.name = "StaleSourceError";
  }
}

const TEXT_MAX_CHARS = 500; // article_translations.title and .excerpt
const clip = (text: string) => Array.from(text.trim()).slice(0, TEXT_MAX_CHARS).join("");
const enState = (row: { status: ArticleStatus; aiDrafted: boolean; updatedAt: Date }) => ({
  status: row.status,
  aiDrafted: row.aiDrafted,
  version: row.updatedAt.toISOString(),
});

/** The saved Thai text of the article and the state of its English, or null when there is no such article. */
export async function loadDraftSource(articleId: string): Promise<DraftSource | null> {
  if (!z.uuid().safeParse(articleId).success) return null;
  const rows = await prisma.articleTranslation.findMany({
    where: { articleId },
    select: { locale: true, title: true, excerpt: true, content: true, contentText: true, status: true, aiDrafted: true, updatedAt: true },
  });
  const th = rows.find((row) => row.locale === "th");
  if (!th) return null;
  const en = rows.find((row) => row.locale === "en");
  return {
    th: { title: th.title, excerpt: th.excerpt, content: th.content, hasText: th.contentText.trim() !== "" },
    en: en ? enState(en) : null,
  };
}

/**
 * Stores an AI translation as the English DRAFT of the article, marked `aiDrafted` (spec §6 step 4). One transaction
 * under the article row lock. A staff save updates the article row too, so its publish guard (AI_DRAFT_NEEDS_REVIEW)
 * reads `aiDrafted` under the same lock; any other overlap with a save ends as 409 SAVE_CONFLICT for the person or as
 * EN_CHANGED here. It writes nothing when English is published or was saved by a person since `enVersion` (plan 1E
 * decision 6), and throws StaleSourceError when the Thai text is no longer `source`. The content is sanitized here,
 * whatever the caller did. A draft is not indexed.
 */
export async function saveEnglishDraft(input: { articleId: string; source: DraftText; enVersion: string | null; draft: DraftText }): Promise<DraftWrite> {
  if (!z.uuid().safeParse(input.articleId).success) return { status: "skipped", reason: "NOT_FOUND" };
  const title = clip(input.draft.title);
  const excerpt = input.draft.excerpt ? clip(input.draft.excerpt) || null : null;
  const content = sanitizeHtml(input.draft.content);
  const contentText = toPlainText(content);
  if (!title || !contentText) throw new Error("the translation draft has no title or no text");
  const now = new Date();

  return prisma.$transaction(async (tx): Promise<DraftWrite> => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM articles WHERE id = ${input.articleId}::uuid FOR UPDATE`;
    if (locked.length === 0) return { status: "skipped", reason: "NOT_FOUND" };
    const rows = await tx.articleTranslation.findMany({ where: { articleId: input.articleId } });
    const th = rows.find((row) => row.locale === "th");
    if (!th) return { status: "skipped", reason: "NOT_FOUND" };
    const en = rows.find((row) => row.locale === "en") ?? null;

    const blocked = draftBlock(en ? enState(en) : null, input.enVersion);
    if (blocked) return { status: "skipped", reason: blocked };
    if (th.title !== input.source.title || th.excerpt !== input.source.excerpt || th.content !== input.source.content) throw new StaleSourceError();

    // updatedById stays as it is: the AI is not a person. A Prisma write, so updated_at moves on purpose: the text
    // changed, and enVersion compares that column (plan 1E decision 6).
    const data = { title, excerpt, content, contentText, status: "DRAFT" as const, ...publishFields(en, "DRAFT", now), aiDrafted: true };
    const saved = en
      ? await tx.articleTranslation.update({ where: { id: en.id }, data, select: { id: true } })
      : await tx.articleTranslation.create({
          data: { articleId: input.articleId, locale: "en", slug: await uniqueSlug(tx, "en", title), ...data },
          select: { id: true },
        });
    // The admin list shows the newest change first.
    await tx.article.update({ where: { id: input.articleId }, data: { updatedAt: now } });
    return { status: "drafted", translationId: saved.id };
  });
}
