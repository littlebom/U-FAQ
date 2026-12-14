import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma";
import type { Locale } from "@/shared/lib/i18n/config";
import { prisma } from "@/shared/lib/infra/prisma";
import { AppError, errors } from "@/shared/lib/utils/errors";
import { generateSlug } from "@/shared/lib/utils/slug";
import { buildPaginationMeta, type PaginationMeta } from "@/shared/types";
import { sanitizeHtml, toPlainText } from "./html";
import { publishFields, resolveEnglishStatus } from "./rules";
import type { AdminArticle, AdminArticleRow, AdminTranslation, ArticleStatus } from "./types";
import type { ArticleListQuery, ArticleNeed, CreateArticleInput, TranslationInput, UpdateArticleInput } from "./validation";

const INCLUDE = { translations: true } satisfies Prisma.ArticleInclude;
type Row = Prisma.ArticleGetPayload<{ include: typeof INCLUDE }>;
type TranslationRow = Row["translations"][number];

/**
 * What a save returns. `toIndex` lists the translations saved as PUBLISHED in this call, or every published one when
 * the article's category changed (chunks carry the category name): they are `indexStatus = PENDING`
 * and plan 1D enqueues `index-translation` for each of them after the transaction has committed (spec §8).
 */
export interface SavedArticle {
  article: AdminArticle;
  toIndex: string[];
}

const EN_RULE = "ฉบับภาษาอังกฤษเผยแพร่ได้เมื่อฉบับภาษาไทยเผยแพร่อยู่เท่านั้น";
const AI_DRAFT_RULE = "ฉบับภาษาอังกฤษเป็นร่างจาก AI กรุณาตรวจแก้และบันทึกก่อนเผยแพร่";

function toAdminTranslation(row: TranslationRow): AdminTranslation {
  return {
    title: row.title,
    slug: row.slug,
    excerpt: row.excerpt,
    content: row.content,
    status: row.status,
    aiDrafted: row.aiDrafted,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toAdminArticle(row: Row): AdminArticle {
  const th = row.translations.find((t) => t.locale === "th");
  if (!th) throw errors.internal("บทความไม่มีฉบับภาษาไทย");
  const en = row.translations.find((t) => t.locale === "en");
  return {
    id: row.id,
    type: row.type,
    categoryId: row.categoryId,
    sortOrder: row.sortOrder,
    viewCount: row.viewCount,
    th: toAdminTranslation(th),
    en: en ? toAdminTranslation(en) : null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function saved(row: Row, savedLocales: Locale[]): SavedArticle {
  return {
    article: toAdminArticle(row),
    toIndex: row.translations.filter((t) => savedLocales.includes(t.locale) && t.status === "PUBLISHED").map((t) => t.id),
  };
}

/** The text columns of a translation: HTML sanitized on the way in (spec §10) and its plain text for pg_trgm. */
function contentFields(input: TranslationInput, status: ArticleStatus) {
  const content = sanitizeHtml(input.content);
  const contentText = toPlainText(content);
  if (status === "PUBLISHED" && !contentText) throw new AppError("CONTENT_REQUIRED", "ต้องมีเนื้อหาก่อนเผยแพร่", 422);
  return { title: input.title, excerpt: input.excerpt, content, contentText };
}

/** A slug nobody uses in this language. generateSlug adds a random suffix, so a second try is already rare. */
export async function uniqueSlug(tx: Prisma.TransactionClient, locale: Locale, title: string): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = generateSlug(title);
    const taken = await tx.articleTranslation.findUnique({ where: { locale_slug: { locale, slug } }, select: { id: true } });
    if (!taken) return slug;
  }
  throw errors.internal("สร้าง slug ของบทความไม่สำเร็จ");
}

async function assertCategoryExists(categoryId: string | null | undefined): Promise<void> {
  if (!categoryId) return;
  const category = await prisma.category.findUnique({ where: { id: categoryId }, select: { id: true } });
  if (!category) throw new AppError("CATEGORY_NOT_FOUND", "ไม่พบหมวดหมู่ที่เลือก", 422);
}

/**
 * Runs a write and names the two races the checks before it cannot rule out: another save took the same slug or added
 * the same language in between (P2002: 409 SAVE_CONFLICT, the person saves again), or the chosen category was deleted
 * in between (P2003: 422 CATEGORY_NOT_FOUND).
 */
async function writing<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    const code = typeof error === "object" && error !== null ? (error as { code?: unknown }).code : undefined;
    if (code === "P2002") throw new AppError("SAVE_CONFLICT", "บันทึกชนกับการแก้ไขอื่น กรุณาบันทึกอีกครั้ง", 409);
    if (code === "P2003") throw new AppError("CATEGORY_NOT_FOUND", "ไม่พบหมวดหมู่ที่เลือก", 422);
    throw error;
  }
}

/**
 * The articles a "needs action" filter keeps (plan 1G decisions 3 and 6), the same three groups the admin home counts,
 * per article: Thai published with no English text at all; an AI draft no person has saved; a published text whose
 * index FAILED. The home counts them in SQL (features/dashboard); tests/db/article-needs.db.test.ts keeps both in step.
 */
const NEEDS: Record<Exclude<ArticleNeed, "any">, Prisma.ArticleWhereInput> = {
  noEnglish: { translations: { some: { locale: "th", status: "PUBLISHED" }, none: { locale: "en" } } },
  aiDraft: { translations: { some: { aiDrafted: true } } },
  indexFailed: { translations: { some: { status: "PUBLISHED", indexStatus: "FAILED" } } },
};

function needsFilter(need: ArticleNeed): Prisma.ArticleWhereInput {
  return need === "any" ? { OR: Object.values(NEEDS) } : NEEDS[need];
}

export async function listArticles(query: ArticleListQuery): Promise<{ data: AdminArticleRow[]; meta: PaginationMeta }> {
  // status and indexStatus each match an article with a translation in that state; AND keeps both conditions.
  const translationFilters: Prisma.ArticleWhereInput[] = [
    ...(query.status ? [{ translations: { some: { status: query.status } } }] : []),
    ...(query.indexStatus ? [{ translations: { some: { indexStatus: query.indexStatus } } }] : []),
    ...(query.needs ? [needsFilter(query.needs)] : []),
  ];
  const where: Prisma.ArticleWhereInput = {
    ...(query.type ? { type: query.type } : {}),
    ...(query.categoryId ? { categoryId: query.categoryId === "none" ? null : query.categoryId } : {}),
    ...(translationFilters.length > 0 ? { AND: translationFilters } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.article.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      skip: (query.page - 1) * query.perPage,
      take: query.perPage,
      include: {
        translations: { select: { locale: true, title: true, status: true, indexStatus: true } },
        category: { select: { id: true, slug: true, translations: { where: { locale: "th" }, select: { name: true } } } },
      },
    }),
    prisma.article.count({ where }),
  ]);

  const data = rows.map((row): AdminArticleRow => {
    const th = row.translations.find((t) => t.locale === "th");
    const en = row.translations.find((t) => t.locale === "en");
    return {
      id: row.id,
      type: row.type,
      sortOrder: row.sortOrder,
      category: row.category ? { id: row.category.id, name: row.category.translations[0]?.name ?? row.category.slug } : null,
      th: { title: th?.title ?? "", status: th?.status ?? "DRAFT", indexStatus: th?.indexStatus ?? "NONE" },
      en: en ? { title: en.title, status: en.status, indexStatus: en.indexStatus } : null,
      updatedAt: row.updatedAt.toISOString(),
    };
  });
  return { data, meta: buildPaginationMeta(query.page, query.perPage, total) };
}

/** The article for the admin form, or null when there is none (an id that is not a uuid is also "none"). */
export async function findArticle(id: string): Promise<AdminArticle | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const row = await prisma.article.findUnique({ where: { id }, include: INCLUDE });
  return row ? toAdminArticle(row) : null;
}

export async function getArticle(id: string): Promise<AdminArticle> {
  const article = await findArticle(id);
  if (!article) throw errors.notFound("ไม่พบบทความ");
  return article;
}

/**
 * Server-only options of `createArticle`, never reachable from the article API's body (plan 2D decision 8).
 * `sourceQuestionId`: the question the article was made from. `within`: more work in the same transaction, after the
 * translations are written; an error thrown there rolls the article back and reaches the caller unchanged.
 */
export interface CreateArticleOptions {
  sourceQuestionId?: string;
  within?: (tx: Prisma.TransactionClient, articleId: string) => Promise<void>;
}

export async function createArticle(userId: string, input: CreateArticleInput, options: CreateArticleOptions = {}): Promise<SavedArticle> {
  const thStatus: ArticleStatus = input.th.status ?? "DRAFT";
  const english = resolveEnglishStatus({
    currentEn: null,
    nextTh: thStatus,
    requestedEn: input.en ? (input.en.status ?? "DRAFT") : undefined,
  });
  if (!english.ok) throw new AppError(english.code, EN_RULE, 422);
  const enStatus: ArticleStatus = english.en ?? "DRAFT";

  const thFields = contentFields(input.th, thStatus);
  const enFields = input.en ? contentFields(input.en, enStatus) : null;
  await assertCategoryExists(input.categoryId);
  const now = new Date();

  const row = await writing(() => prisma.$transaction(async (tx) => {
    const article = await tx.article.create({
      data: {
        type: input.type,
        categoryId: input.categoryId,
        sortOrder: input.sortOrder,
        createdById: userId,
        sourceQuestionId: options.sourceQuestionId ?? null,
      },
    });
    await tx.articleTranslation.create({
      data: {
        articleId: article.id,
        locale: "th",
        slug: await uniqueSlug(tx, "th", thFields.title),
        ...thFields,
        status: thStatus,
        ...publishFields(null, thStatus, now),
        aiDrafted: false,
        updatedById: userId,
      },
    });
    if (enFields) {
      await tx.articleTranslation.create({
        data: {
          articleId: article.id,
          locale: "en",
          slug: await uniqueSlug(tx, "en", enFields.title),
          ...enFields,
          status: enStatus,
          ...publishFields(null, enStatus, now),
          aiDrafted: false,
          updatedById: userId,
        },
      });
    }
    if (options.within) await options.within(tx, article.id);
    return tx.article.findUniqueOrThrow({ where: { id: article.id }, include: INCLUDE });
  }));
  return saved(row, enFields ? ["th", "en"] : ["th"]);
}

export async function updateArticle(userId: string, id: string, input: UpdateArticleInput): Promise<SavedArticle> {
  if (!z.uuid().safeParse(id).success) throw errors.notFound("ไม่พบบทความ");
  const existing = await prisma.article.findUnique({ where: { id }, include: INCLUDE });
  if (!existing) throw errors.notFound("ไม่พบบทความ");
  const curTh = existing.translations.find((t) => t.locale === "th");
  if (!curTh) throw errors.internal("บทความไม่มีฉบับภาษาไทย");
  const curEn = existing.translations.find((t) => t.locale === "en") ?? null;

  const thStatus: ArticleStatus = input.th?.status ?? curTh.status;
  const removeEn = input.en === null;
  const english = resolveEnglishStatus({
    currentEn: removeEn ? null : (curEn?.status ?? null),
    nextTh: thStatus,
    requestedEn: input.en?.status,
  });
  if (!english.ok) throw new AppError(english.code, EN_RULE, 422);
  const enStatus: ArticleStatus = english.en ?? "DRAFT";

  const thFields = input.th ? contentFields(input.th, thStatus) : null;
  const enFields = input.en ? contentFields(input.en, enStatus) : null;
  if (input.categoryId !== undefined) await assertCategoryExists(input.categoryId);
  const categoryChanged = input.categoryId !== undefined && input.categoryId !== existing.categoryId;
  const now = new Date();

  const row = await writing(() => prisma.$transaction(async (tx) => {
    // updatedAt is set by hand so the admin list (newest change first) moves this article up even when only a translation changed.
    await tx.article.update({
      where: { id },
      data: {
        updatedAt: now,
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      },
    });

    if (input.en?.status === "PUBLISHED") {
      // Spec §6 step 5: an AI draft is published only after a staff save. Read here, under the article row lock the
      // update above took: a draft job that finished just before this save (it takes the same lock) is seen.
      const storedEn = await tx.articleTranslation.findUnique({
        where: { articleId_locale: { articleId: id, locale: "en" } },
        select: { aiDrafted: true },
      });
      if (storedEn?.aiDrafted) throw new AppError("AI_DRAFT_NEEDS_REVIEW", AI_DRAFT_RULE, 422);
    }

    if (thFields) {
      await tx.articleTranslation.update({
        where: { id: curTh.id },
        data: { ...thFields, status: thStatus, ...publishFields(curTh, thStatus, now), aiDrafted: false, updatedById: userId },
      });
      if (thStatus === "DRAFT") await tx.articleChunk.deleteMany({ where: { translationId: curTh.id } });
    }

    if (removeEn) {
      // The chunks go with the translation (ON DELETE CASCADE).
      await tx.articleTranslation.deleteMany({ where: { articleId: id, locale: "en" } });
    } else if (enFields) {
      const data = { ...enFields, status: enStatus, ...publishFields(curEn, enStatus, now), aiDrafted: false, updatedById: userId };
      if (curEn) {
        await tx.articleTranslation.update({ where: { id: curEn.id }, data });
        if (enStatus === "DRAFT") await tx.articleChunk.deleteMany({ where: { translationId: curEn.id } });
      } else {
        await tx.articleTranslation.create({
          data: { articleId: id, locale: "en", slug: await uniqueSlug(tx, "en", enFields.title), ...data },
        });
      }
    } else if (english.cascaded && curEn) {
      // Thai went back to draft and the request did not mention English: English follows (spec §4).
      await tx.articleTranslation.update({
        where: { id: curEn.id },
        data: { status: "DRAFT", ...publishFields(curEn, "DRAFT", now), updatedById: userId },
      });
      await tx.articleChunk.deleteMany({ where: { translationId: curEn.id } });
    }

    if (categoryChanged) {
      // Every chunk starts with the category name (spec §8 step 3): whatever is published is indexed again.
      await tx.articleTranslation.updateMany({
        where: { articleId: id, status: "PUBLISHED" },
        data: { indexStatus: "PENDING", indexError: null },
      });
    }

    return tx.article.findUniqueOrThrow({ where: { id }, include: INCLUDE });
  }));

  const savedLocales: Locale[] = categoryChanged
    ? ["th", "en"]
    : [...(thFields ? (["th"] as const) : []), ...(enFields ? (["en"] as const) : [])];
  return saved(row, savedLocales);
}

/** Deletes the article with its translations and their chunks (ON DELETE CASCADE). */
export async function deleteArticle(id: string): Promise<void> {
  if (!(await findArticle(id))) throw errors.notFound("ไม่พบบทความ");
  await prisma.article.delete({ where: { id } });
}

/**
 * "ทำดัชนีใหม่" (spec §8): every published translation of the article waits for the index again. Raw SQL, so
 * `updated_at` keeps meaning "last edited by a person". Returns the ids to queue.
 */
export async function requestReindex(id: string): Promise<string[]> {
  if (!z.uuid().safeParse(id).success) throw errors.notFound("ไม่พบบทความ");
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    UPDATE article_translations SET index_status = 'PENDING', index_error = NULL
    WHERE article_id = ${id}::uuid AND status = 'PUBLISHED' RETURNING id`;
  if (rows.length > 0) return rows.map((row) => row.id);
  const exists = await prisma.article.findUnique({ where: { id }, select: { id: true } });
  if (!exists) throw errors.notFound("ไม่พบบทความ");
  throw new AppError("NOTHING_TO_INDEX", "บทความนี้ยังไม่มีฉบับที่เผยแพร่", 422);
}

/** The most translations one "re-index the failed ones" request queues; a second click takes the rest. */
export const REINDEX_FAILED_LIMIT = 500;

/**
 * "ทำดัชนีที่ล้มเหลวใหม่" (plan 1G): every published translation whose index FAILED waits for the index again, oldest
 * first, at most REINDEX_FAILED_LIMIT in one call. Raw SQL, so `updated_at` keeps meaning "last edited by a person".
 * Rows another request is changing right now are skipped, not waited for. Returns the ids to queue; none is not an error.
 */
export async function requestReindexFailed(): Promise<string[]> {
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    UPDATE article_translations SET index_status = 'PENDING', index_error = NULL
    WHERE id IN (
      SELECT id FROM article_translations
      WHERE status = 'PUBLISHED' AND index_status = 'FAILED'
      ORDER BY updated_at, id
      LIMIT ${REINDEX_FAILED_LIMIT}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id`;
  return rows.map((row) => row.id);
}
