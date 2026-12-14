import "server-only";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import type { Locale } from "@/shared/lib/i18n/config";
import { usageWindow } from "./time";
import type { DashboardData, IndexState, NeedItem, NeedKind, RecentEdit, TopArticle, UserCounts, UserRole } from "./types";
import { fillUsageDays, usageTotals, type UsageRow } from "./usage-chart";
import { latestPerArticle, NEEDS_SHOWN } from "./view";

/** Rows of the "most viewed" card. */
export const TOP_VIEWED = 8;
/** Rows of the "recently edited" card. */
export const RECENT_EDITS = 5;

export interface DashboardOptions {
  /** true only for an ADMIN: the user counts are read and returned (spec §5: users are the ADMIN's business) */
  includeUsers: boolean;
  /** the instant "today" and the 30-day window are measured from; tests pass a fixed one */
  now?: Date;
}

/**
 * One pass over articles. `needs` counts the articles in at least one "needs action" group, each once: the same
 * three conditions as NEEDS in the articles service (`listArticles({ needs: "any" })`).
 */
async function articleCounts(): Promise<{ articles: DashboardData["articles"]; needs: number }> {
  const [row] = await prisma.$queryRaw<Array<{ total: number; published: number; views: number; needs: number }>>`
    SELECT count(*)::int AS total,
           count(*) FILTER (WHERE th.status = 'PUBLISHED')::int AS published,
           coalesce(sum(a.view_count), 0)::float8 AS views,
           count(*) FILTER (WHERE
             (th.status = 'PUBLISHED' AND NOT EXISTS (
               SELECT 1 FROM article_translations en WHERE en.article_id = a.id AND en.locale = 'en'))
             OR EXISTS (SELECT 1 FROM article_translations t WHERE t.article_id = a.id AND t.ai_drafted)
             OR EXISTS (SELECT 1 FROM article_translations t
                         WHERE t.article_id = a.id AND t.status = 'PUBLISHED' AND t.index_status = 'FAILED'))::int AS needs
    FROM articles a
    LEFT JOIN article_translations th ON th.article_id = a.id AND th.locale = 'th'`;
  return {
    articles: { total: row.total, published: row.published, draft: row.total - row.published, views: row.views },
    needs: row.needs,
  };
}

interface TranslationCounts {
  published_th: number;
  published_en: number;
  ai_drafts: number;
  ready: number;
  pending: number;
  failed: number;
  none: number;
  no_english: number;
  ai_draft_articles: number;
  failed_articles: number;
}

/**
 * One pass over article_translations: published per language, AI drafts and index states (per translation), and the
 * three "needs action" groups (per article: an article whose Thai and English both failed counts once).
 */
async function translationCounts(): Promise<TranslationCounts> {
  const [row] = await prisma.$queryRaw<TranslationCounts[]>`
    SELECT count(*) FILTER (WHERE t.status = 'PUBLISHED' AND t.locale = 'th')::int AS published_th,
           count(*) FILTER (WHERE t.status = 'PUBLISHED' AND t.locale = 'en')::int AS published_en,
           count(*) FILTER (WHERE t.ai_drafted)::int AS ai_drafts,
           count(*) FILTER (WHERE t.status = 'PUBLISHED' AND t.index_status = 'READY')::int AS ready,
           count(*) FILTER (WHERE t.status = 'PUBLISHED' AND t.index_status = 'PENDING')::int AS pending,
           count(*) FILTER (WHERE t.status = 'PUBLISHED' AND t.index_status = 'FAILED')::int AS failed,
           count(*) FILTER (WHERE t.status = 'PUBLISHED' AND t.index_status = 'NONE')::int AS none,
           count(*) FILTER (WHERE t.locale = 'th' AND t.status = 'PUBLISHED' AND NOT EXISTS (
             SELECT 1 FROM article_translations en WHERE en.article_id = t.article_id AND en.locale = 'en'))::int AS no_english,
           count(DISTINCT t.article_id) FILTER (WHERE t.ai_drafted)::int AS ai_draft_articles,
           count(DISTINCT t.article_id) FILTER (WHERE t.status = 'PUBLISHED' AND t.index_status = 'FAILED')::int AS failed_articles
    FROM article_translations t`;
  return row;
}

async function categoryCounts(): Promise<DashboardData["categories"]> {
  const [row] = await prisma.$queryRaw<Array<{ total: number; active: number }>>`
    SELECT count(*)::int AS total, count(*) FILTER (WHERE is_active)::int AS active FROM categories`;
  return row;
}

/** The newest NEEDS_SHOWN articles of each kind in one query, newest first. A kind lists an article once. */
async function needItems(): Promise<NeedItem[]> {
  const rows = await prisma.$queryRaw<
    Array<{ kind: NeedKind; article_id: string; locale: Locale | "both" | null; at: Date; title: string; category_name: string | null }>
  >`
    WITH picked AS (
      (SELECT 'noEnglish'::text AS kind, th.article_id, NULL::text AS locale, coalesce(th.published_at, th.updated_at) AS at
         FROM article_translations th
        WHERE th.locale = 'th' AND th.status = 'PUBLISHED'
          AND NOT EXISTS (SELECT 1 FROM article_translations en WHERE en.article_id = th.article_id AND en.locale = 'en')
        ORDER BY at DESC, th.article_id LIMIT ${NEEDS_SHOWN})
      UNION ALL
      (SELECT 'aiDraft', t.article_id, t.locale::text, t.updated_at
         FROM article_translations t
        WHERE t.ai_drafted
        ORDER BY t.updated_at DESC, t.article_id LIMIT ${NEEDS_SHOWN})
      UNION ALL
      (SELECT 'indexFailed', t.article_id, CASE WHEN count(*) > 1 THEN 'both' ELSE min(t.locale::text) END, max(t.updated_at) AS at
         FROM article_translations t
        WHERE t.status = 'PUBLISHED' AND t.index_status = 'FAILED'
        GROUP BY t.article_id
        ORDER BY at DESC, t.article_id LIMIT ${NEEDS_SHOWN})
    )
    SELECT p.kind, p.article_id, p.locale, p.at, th.title, ct.name AS category_name
    FROM picked p
    JOIN articles a ON a.id = p.article_id
    JOIN article_translations th ON th.article_id = a.id AND th.locale = 'th'
    LEFT JOIN category_translations ct ON ct.category_id = a.category_id AND ct.locale = 'th'
    ORDER BY p.at DESC, p.article_id, p.kind, p.locale`;
  return rows.map((row) => ({
    kind: row.kind,
    articleId: row.article_id,
    title: row.title,
    categoryName: row.category_name,
    locale: row.locale,
    at: row.at.toISOString(),
  }));
}

async function topViewed(): Promise<TopArticle[]> {
  const rows = await prisma.$queryRaw<Array<{ article_id: string; title: string; category_name: string | null; views: number }>>`
    SELECT a.id AS article_id, th.title, ct.name AS category_name, a.view_count AS views
    FROM articles a
    JOIN article_translations th ON th.article_id = a.id AND th.locale = 'th'
    LEFT JOIN category_translations ct ON ct.category_id = a.category_id AND ct.locale = 'th'
    WHERE a.view_count > 0
    ORDER BY a.view_count DESC, a.id
    LIMIT ${TOP_VIEWED}`;
  return rows.map((row) => ({ articleId: row.article_id, title: row.title, categoryName: row.category_name, views: row.views }));
}

/**
 * The articles written to last. An article has at most two translations, so the newest 2 × RECENT_EDITS translation
 * rows always hold RECENT_EDITS different articles when that many exist.
 */
async function recentEdits(): Promise<RecentEdit[]> {
  const rows = await prisma.$queryRaw<
    Array<{ article_id: string; updated_at: Date; ai_drafted: boolean; editor_name: string | null; title: string; category_name: string | null; locales: Locale[] }>
  >`
    SELECT t.article_id, t.updated_at, t.ai_drafted, u.name AS editor_name, th.title, ct.name AS category_name,
           (SELECT array_agg(x.locale::text ORDER BY x.locale) FROM article_translations x WHERE x.article_id = t.article_id) AS locales
    FROM article_translations t
    JOIN articles a ON a.id = t.article_id
    JOIN article_translations th ON th.article_id = t.article_id AND th.locale = 'th'
    LEFT JOIN users u ON u.id = t.updated_by_id
    LEFT JOIN category_translations ct ON ct.category_id = a.category_id AND ct.locale = 'th'
    ORDER BY t.updated_at DESC, t.id
    LIMIT ${RECENT_EDITS * 2}`;
  const newest = latestPerArticle(
    rows.map((row) => ({ ...row, articleId: row.article_id })),
    RECENT_EDITS,
  );
  return newest.map((row) => ({
    articleId: row.article_id,
    title: row.title,
    categoryName: row.category_name,
    locales: row.locales,
    // An AI draft keeps the updated_by of the last person (or none): the AI is not a person, so no name is shown for it.
    editorName: row.ai_drafted ? null : row.editor_name,
    byAi: row.ai_drafted,
    updatedAt: row.updated_at.toISOString(),
  }));
}

/**
 * AI calls per Bangkok calendar day and feature. Database sessions run in UTC (plan 1F), so the day is cut with
 * `AT TIME ZONE 'Asia/Bangkok'` on purpose: a call at 01:00 in Bangkok belongs to that Bangkok day, not to the UTC day
 * before. The bounds are instants computed by usageWindow and sent as ISO text, so no time zone setting can move them.
 */
async function usage(now: Date): Promise<DashboardData["usage"]> {
  const window = usageWindow(now);
  const rows = await prisma.$queryRaw<UsageRow[]>`
    SELECT to_char((created_at AT TIME ZONE 'Asia/Bangkok')::date, 'YYYY-MM-DD') AS day, feature::text AS feature,
           count(*)::int AS calls, coalesce(sum(input_tokens + output_tokens), 0)::float8 AS tokens
    FROM ai_usage
    WHERE created_at >= ${window.start.toISOString()}::timestamptz AND created_at < ${window.end.toISOString()}::timestamptz
    GROUP BY 1, 2`;
  const days = fillUsageDays(window.days, rows);
  return { days, totals: usageTotals(days) };
}

async function userCounts(): Promise<UserCounts> {
  const rows = await prisma.$queryRaw<Array<{ role: UserRole; is_active: boolean; n: number }>>`
    SELECT role::text AS role, is_active, count(*)::int AS n FROM users GROUP BY 1, 2`;
  const counts: UserCounts = { active: { USER: 0, STAFF: 0, SUPERVISOR: 0, ADMIN: 0 }, closed: 0 };
  for (const row of rows) {
    if (row.is_active) counts.active[row.role] += row.n;
    else counts.closed += row.n;
  }
  return counts;
}

/**
 * Every number of the /admin home, read with eight aggregate queries that run side by side (seven for STAFF). No
 * query runs per row. Throws when the database cannot be read; the page shows its "not loaded" view.
 */
export async function getDashboard(options: DashboardOptions): Promise<DashboardData> {
  const now = options.now ?? new Date();
  const [{ articles, needs: needsTotal }, counts, categories, items, top, recent, usageData, users] = await Promise.all([
    articleCounts(),
    translationCounts(),
    categoryCounts(),
    needItems(),
    topViewed(),
    recentEdits(),
    usage(now),
    options.includeUsers ? userCounts() : Promise.resolve(null),
  ]);
  const index: Record<IndexState, number> = { READY: counts.ready, PENDING: counts.pending, FAILED: counts.failed, NONE: counts.none };
  return {
    generatedAt: now.toISOString(),
    articles,
    translations: { publishedTh: counts.published_th, publishedEn: counts.published_en, aiDrafts: counts.ai_drafts },
    categories,
    index,
    needs: {
      total: needsTotal,
      counts: { noEnglish: counts.no_english, aiDraft: counts.ai_draft_articles, indexFailed: counts.failed_articles },
      items,
    },
    topViewed: top,
    recent,
    usage: usageData,
    users,
  };
}

/**
 * The number beside "บทความ" in the admin menu: English texts that are AI drafts no person has saved yet. The admin
 * layout calls this on every page, so it never throws: when the count cannot be read it logs and answers 0.
 */
export async function countAiDrafts(): Promise<number> {
  try {
    return await prisma.articleTranslation.count({ where: { aiDrafted: true } });
  } catch (err) {
    logger.warn("AI draft count not read", { component: "dashboard", err: err instanceof Error ? err.message : String(err) });
    return 0;
  }
}
