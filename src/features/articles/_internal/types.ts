import type { Locale } from "@/shared/lib/i18n/config";

export type ArticleType = "FAQ" | "GUIDE";
export type ArticleStatus = "DRAFT" | "PUBLISHED";
export type IndexStatus = "NONE" | "PENDING" | "READY" | "FAILED";

export interface CategoryText {
  name: string;
  description: string | null;
}

/** A category as the admin pages and `/api/v1/admin/categories` show it. `en` is null when there is no English name. */
export interface AdminCategory {
  id: string;
  slug: string;
  icon: string | null;
  sortOrder: number;
  isActive: boolean;
  th: CategoryText;
  en: CategoryText | null;
  articleCount: number;
}

/** One language of an article in the admin form. Dates are ISO strings. */
export interface AdminTranslation {
  title: string;
  slug: string;
  excerpt: string | null;
  content: string;
  status: ArticleStatus;
  /** true while the text is an AI draft that no person has saved yet (spec §6) */
  aiDrafted: boolean;
  publishedAt: string | null;
  updatedAt: string;
}

export interface AdminArticle {
  id: string;
  type: ArticleType;
  categoryId: string | null;
  sortOrder: number;
  viewCount: number;
  th: AdminTranslation;
  en: AdminTranslation | null;
  updatedAt: string;
}

/** A row of the admin article table. `category.name` is the Thai name. */
export interface AdminArticleRow {
  id: string;
  type: ArticleType;
  sortOrder: number;
  category: { id: string; name: string } | null;
  th: { title: string; status: ArticleStatus; indexStatus: IndexStatus };
  en: { title: string; status: ArticleStatus; indexStatus: IndexStatus } | null;
  updatedAt: string;
}

/** An active category on the Portal, in the visitor's language (the Thai name when there is no English one). */
export interface PublicCategory {
  id: string;
  slug: string;
  icon: string | null;
  name: string;
  description: string | null;
  articleCount: number;
}

/** A published article in a Portal list. `contentLocale` differs from the page language when /en shows Thai text. */
export interface PublicArticleLink {
  id: string;
  type: ArticleType;
  title: string;
  slug: string;
  excerpt: string | null;
  contentLocale: Locale;
  category: { slug: string; name: string } | null;
  /** when the article was last edited (ISO) */
  updatedAt: string;
}

export interface TocItem {
  id: string;
  text: string;
  level: 2 | 3;
}

/** A published article on its page. `html` is sanitized and its h2/h3 carry the ids in `toc`. */
export interface PublicArticle extends PublicArticleLink {
  categoryId: string | null;
  html: string;
  toc: TocItem[];
  publishedAt: string | null;
  updatedAt: string;
  /** the slug of each published language of this article */
  alternates: Partial<Record<Locale, string>>;
}

export type PublicArticleResult =
  | { kind: "found"; article: PublicArticle }
  | { kind: "redirect"; slug: string }
  | { kind: "missing" };

/** Why a translation draft was not written. MODEL: the model failed on every attempt. */
export type DraftFailure = "MODEL" | "EN_PUBLISHED" | "EN_CHANGED" | "TH_EMPTY" | "NOT_FOUND";

/** The answer of GET /api/v1/admin/articles/[id]/translation-draft (plan 1E decision 8). */
export type DraftStatus = { state: "idle" } | { state: "running" } | { state: "done" } | { state: "failed"; reason: DraftFailure };
