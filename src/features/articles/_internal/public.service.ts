import "server-only";
import type { Prisma } from "@/generated/prisma";
import type { Locale } from "@/shared/lib/i18n/config";
import { prisma } from "@/shared/lib/infra/prisma";
import { makeExcerpt, prepareArticle } from "./html";
import { pickTranslation } from "./rules";
import type { ArticleType, PublicArticle, PublicArticleLink, PublicArticleResult, PublicCategory } from "./types";

/** An article is public when its Thai translation is published: English is never published without it (spec §4). */
const PUBLISHED: Prisma.ArticleWhereInput = { translations: { some: { locale: "th", status: "PUBLISHED" } } };

/** Lists leave out the articles of a hidden category; their own URLs still work (plan decision 15). */
const LISTED: Prisma.ArticleWhereInput = { ...PUBLISHED, OR: [{ categoryId: null }, { category: { isActive: true } }] };

const CATEGORY_INCLUDE = {
  translations: true,
  _count: { select: { articles: { where: PUBLISHED } } },
} satisfies Prisma.CategoryInclude;
type CategoryRow = Prisma.CategoryGetPayload<{ include: typeof CATEGORY_INCLUDE }>;

const LINK_INCLUDE = {
  translations: {
    where: { status: "PUBLISHED" },
    select: { locale: true, title: true, slug: true, excerpt: true, contentText: true },
  },
  category: { include: { translations: true } },
} satisfies Prisma.ArticleInclude;
type LinkRow = Prisma.ArticleGetPayload<{ include: typeof LINK_INCLUDE }>;

const ARTICLE_INCLUDE = {
  article: { include: { translations: { where: { status: "PUBLISHED" } }, category: { include: { translations: true } } } },
} satisfies Prisma.ArticleTranslationInclude;

type CategoryRef = { slug: string; isActive: boolean; translations: Array<{ locale: Locale; name: string }> };

function toPublicCategory(row: CategoryRow, locale: Locale): PublicCategory {
  const text = pickTranslation(row.translations, locale);
  return {
    id: row.id,
    slug: row.slug,
    icon: row.icon,
    name: text?.name ?? row.slug,
    description: text?.description ?? null,
    articleCount: row._count.articles,
  };
}

/** The category to show beside an article: none when it is hidden (plan decision 15). */
function categoryLink(category: CategoryRef | null, locale: Locale): { slug: string; name: string } | null {
  if (!category || !category.isActive) return null;
  return { slug: category.slug, name: pickTranslation(category.translations, locale)?.name ?? category.slug };
}

function toLink(row: LinkRow, locale: Locale): PublicArticleLink | null {
  const text = pickTranslation(row.translations, locale);
  if (!text) return null;
  return {
    id: row.id,
    type: row.type,
    title: text.title,
    slug: text.slug,
    excerpt: makeExcerpt(text.excerpt, text.contentText),
    contentLocale: text.locale,
    category: categoryLink(row.category, locale),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listPublicCategories(locale: Locale): Promise<PublicCategory[]> {
  const rows = await prisma.category.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: CATEGORY_INCLUDE,
  });
  return rows.map((row) => toPublicCategory(row, locale));
}

export async function getPublicCategory(locale: Locale, slug: string): Promise<PublicCategory | null> {
  const row = await prisma.category.findFirst({ where: { slug, isActive: true }, include: CATEGORY_INCLUDE });
  return row ? toPublicCategory(row, locale) : null;
}

const ORDER = {
  manual: [{ sortOrder: "asc" }, { createdAt: "desc" }],
  views: [{ viewCount: "desc" }, { createdAt: "desc" }],
  updated: [{ updatedAt: "desc" }, { createdAt: "desc" }],
} satisfies Record<string, Prisma.ArticleOrderByWithRelationInput[]>;

/** Published articles as links, without those of a hidden category. In `/en` an article without a published English translation appears with its Thai text. */
export async function listPublicArticles(params: {
  locale: Locale;
  categoryId?: string;
  type?: ArticleType;
  /** manual: staff's order; views: the most read first; updated: the most recently edited first */
  orderBy?: "manual" | "views" | "updated";
  limit?: number;
  excludeId?: string;
}): Promise<PublicArticleLink[]> {
  const rows = await prisma.article.findMany({
    where: {
      ...LISTED,
      ...(params.categoryId ? { categoryId: params.categoryId } : {}),
      ...(params.type ? { type: params.type } : {}),
      ...(params.excludeId ? { id: { not: params.excludeId } } : {}),
    },
    orderBy: ORDER[params.orderBy ?? "manual"],
    take: Math.min(params.limit ?? 100, 100),
    include: LINK_INCLUDE,
  });
  return rows.flatMap((row) => {
    const link = toLink(row, params.locale);
    return link ? [link] : [];
  });
}

/** The links of these articles in `locale`, for search results: listed articles only (hidden categories and drafts are not). */
export async function getPublicArticleLinks(locale: Locale, ids: readonly string[]): Promise<Map<string, PublicArticleLink>> {
  const out = new Map<string, PublicArticleLink>();
  if (ids.length === 0) return out;
  const rows = await prisma.article.findMany({ where: { ...LISTED, id: { in: [...ids] } }, include: LINK_INCLUDE });
  for (const row of rows) {
    const link = toLink(row, locale);
    if (link) out.set(row.id, link);
  }
  return out;
}

/**
 * The article for `/[locale]/a/[slug]` (spec §6, plan decision 9).
 * - A published translation in `locale` has this slug: found.
 * - Only the other language has this slug: redirect to this language's slug when that translation is published;
 *   otherwise, for `/en`, found with the Thai text (`contentLocale: "th"`).
 * - Nothing published has this slug: missing.
 */
export async function getPublicArticle(locale: Locale, slug: string): Promise<PublicArticleResult> {
  // `article: PUBLISHED` holds the two-language rule here too: an English row is public only while its Thai one is.
  const matches = await prisma.articleTranslation.findMany({
    where: { slug, status: "PUBLISHED", article: PUBLISHED },
    include: ARTICLE_INCLUDE,
  });
  const exact = matches.find((match) => match.locale === locale);
  const hit = exact ?? matches[0];
  if (!hit) return { kind: "missing" };

  const published = hit.article.translations;
  if (!exact) {
    const sameArticleHere = published.find((t) => t.locale === locale);
    if (sameArticleHere) return { kind: "redirect", slug: sameArticleHere.slug };
    if (hit.locale !== "th") return { kind: "missing" };
  }

  const { html, toc } = prepareArticle(hit.content);
  const category = categoryLink(hit.article.category, locale);
  const alternates: Partial<Record<Locale, string>> = {};
  for (const t of published) alternates[t.locale] = t.slug;

  const article: PublicArticle = {
    id: hit.article.id,
    type: hit.article.type,
    title: hit.title,
    slug: hit.slug,
    excerpt: makeExcerpt(hit.excerpt, hit.contentText),
    contentLocale: hit.locale,
    category,
    categoryId: category ? hit.article.categoryId : null,
    html,
    toc,
    publishedAt: hit.publishedAt?.toISOString() ?? null,
    updatedAt: hit.updatedAt.toISOString(),
    alternates,
  };
  return { kind: "found", article };
}

/** One more view. Raw SQL on purpose: a Prisma update would also move `updated_at`, which orders the admin list. */
export async function recordArticleView(articleId: string): Promise<void> {
  await prisma.$executeRaw`UPDATE articles SET view_count = view_count + 1 WHERE id = ${articleId}::uuid`;
}
