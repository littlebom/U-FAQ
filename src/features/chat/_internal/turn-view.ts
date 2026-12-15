import "server-only";
import { articlePath } from "@/features/articles/server";
import { Prisma } from "@/generated/prisma";
import type { Locale } from "@/shared/lib/i18n/config";
import { prisma } from "@/shared/lib/infra/prisma";
import type { TurnView } from "./types";

/** What every reader of a turn selects. No `standaloneQuery`: that is for staff (plan 3C). */
export const TURN_SELECT = {
  id: true,
  question: true,
  outcome: true,
  answer: true,
  feedback: true,
  createdAt: true,
  sources: { select: { articleId: true, locale: true, title: true }, orderBy: { position: "asc" } },
} satisfies Prisma.ChatTurnSelect;

export type StoredTurn = Prisma.ChatTurnGetPayload<{ select: typeof TURN_SELECT }>;

/**
 * The slug of every translation of these articles that the Portal shows now, by `<articleId>:<locale>`. The same rule
 * as the search's candidates: published, of an article whose Thai is published, not in a hidden category.
 */
async function publicSlugs(articleIds: string[]): Promise<Map<string, string>> {
  if (articleIds.length === 0) return new Map();
  const rows = await prisma.$queryRaw<Array<{ article_id: string; locale: string; slug: string }>>`
    SELECT t.article_id, t.locale::text AS locale, t.slug
    FROM article_translations t
    JOIN articles a ON a.id = t.article_id
    LEFT JOIN categories c ON c.id = a.category_id
    WHERE t.article_id IN (${Prisma.join(articleIds.map((id) => Prisma.sql`${id}::uuid`))})
      AND t.status = 'PUBLISHED'
      AND (a.category_id IS NULL OR c.is_active)
      AND EXISTS (SELECT 1 FROM article_translations th WHERE th.article_id = t.article_id AND th.locale = 'th' AND th.status = 'PUBLISHED')`;
  return new Map(rows.map((row) => [`${row.article_id}:${row.locale}`, row.slug]));
}

function view(turn: StoredTurn, url: (source: StoredTurn["sources"][number]) => string | null): TurnView {
  return {
    id: turn.id,
    question: turn.question,
    outcome: turn.outcome,
    answer: turn.answer,
    sources: turn.sources.map((source) => ({ title: source.title, url: url(source) })),
    feedback: turn.feedback,
    createdAt: turn.createdAt.toISOString(),
  };
}

/**
 * Stored turns as the API shows them. A source's link is built here, from the database, for the page language
 * `locale`; a source whose translation is no longer public keeps the title it was cited under and has no link.
 */
export async function toTurnViews(turns: StoredTurn[], locale: Locale): Promise<TurnView[]> {
  const slugs = await publicSlugs([...new Set(turns.flatMap((turn) => turn.sources.map((source) => source.articleId)))]);
  return turns.map((turn) =>
    view(turn, (source) => {
      const slug = slugs.get(`${source.articleId}:${source.locale}`);
      return slug ? articlePath(locale, slug) : null;
    }),
  );
}

/** Stored turns as the API shows them when the links of their sources cannot be built: every source keeps its title, no link. */
export function toUnlinkedTurnViews(turns: StoredTurn[]): TurnView[] {
  return turns.map((turn) => view(turn, () => null));
}
