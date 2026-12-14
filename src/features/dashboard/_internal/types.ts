import type { AiFeatureName } from "@/shared/lib/ai/metered";
import type { Locale } from "@/shared/lib/i18n/config";

/** The same four states as the articles feature's IndexStatus (the `IndexStatus` enum of prisma/schema.prisma). */
export type IndexState = "READY" | "PENDING" | "FAILED" | "NONE";
export type UserRole = "USER" | "STAFF" | "SUPERVISOR" | "ADMIN";

/** Why an article is in the "needs action" list (plan 1G decision 3). Every group is counted per article. */
export type NeedKind = "noEnglish" | "aiDraft" | "indexFailed";

export interface NeedItem {
  kind: NeedKind;
  articleId: string;
  /** the Thai title */
  title: string;
  /** the Thai name of the category; null: the article has none */
  categoryName: string | null;
  /** indexFailed: the language that failed, "both" when Thai and English did; aiDraft: "en"; noEnglish: null */
  locale: Locale | "both" | null;
  /** ISO time. noEnglish: when Thai was published; aiDraft: when the draft was written; indexFailed: the last edit of a failed text */
  at: string;
}

export interface TopArticle {
  articleId: string;
  title: string;
  categoryName: string | null;
  views: number;
}

export interface RecentEdit {
  articleId: string;
  title: string;
  categoryName: string | null;
  /** the languages the article has, Thai first */
  locales: Locale[];
  /** the display name of the person who saved last; null: the account is gone, or the last write was an AI draft */
  editorName: string | null;
  /** true: the last write was an AI translation draft, not a person's save */
  byAi: boolean;
  /** ISO time of the last write */
  updatedAt: string;
}

/** One Bangkok calendar day of AI calls. */
export interface UsageDay {
  /** YYYY-MM-DD, a day in Asia/Bangkok */
  day: string;
  calls: Record<AiFeatureName, number>;
  tokens: Record<AiFeatureName, number>;
}

export interface UsageTotals {
  calls: Record<AiFeatureName, number>;
  tokens: Record<AiFeatureName, number>;
  allCalls: number;
  allTokens: number;
}

export interface UserCounts {
  /** active accounts per role */
  active: Record<UserRole, number>;
  /** accounts with isActive = false, any role */
  closed: number;
}

/** Everything the /admin home shows. Every number is read from the database when the page is rendered. */
export interface DashboardData {
  /** ISO time the numbers were read; relative times on the page are measured from it */
  generatedAt: string;
  articles: {
    total: number;
    /** articles whose Thai text is PUBLISHED */
    published: number;
    /** articles whose Thai text is a DRAFT */
    draft: number;
    /** the sum of view_count */
    views: number;
  };
  translations: { publishedTh: number; publishedEn: number; aiDrafts: number };
  categories: { total: number; active: number };
  /** PUBLISHED translations by index state */
  index: Record<IndexState, number>;
  needs: {
    /** articles in at least one group, each counted once: what `/admin/articles?needs=any` lists */
    total: number;
    /** articles per group, the real totals; an article in two groups is in both, so the sum can exceed `total` */
    counts: Record<NeedKind, number>;
    /** the newest articles of each kind (at most NEEDS_SHOWN per kind), newest first */
    items: NeedItem[];
  };
  topViewed: TopArticle[];
  recent: RecentEdit[];
  usage: { days: UsageDay[]; totals: UsageTotals };
  /** null unless the reader is an ADMIN */
  users: UserCounts | null;
}
