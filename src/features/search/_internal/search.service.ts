import "server-only";
import { Prisma } from "@/generated/prisma";
import { getPublicArticleLinks } from "@/features/articles/server";
import { getAi } from "@/shared/lib/ai/provider";
import { toVectorLiteral } from "@/shared/lib/ai/vector";
import type { Locale } from "@/shared/lib/i18n/config";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { withTimeout } from "@/shared/lib/infra/queue/define-queue";
import { AppError } from "@/shared/lib/utils/errors";
import {
  CANDIDATE_LIMIT,
  KNOWLEDGE_DEFAULT_LIMIT,
  KNOWLEDGE_MAX_LIMIT,
  LEXICAL_MIN_SIMILARITY,
  QUERY_EMBED_TIMEOUT_MS,
  RESULT_LIMIT,
  SEMANTIC_MIN_SIMILARITY,
} from "./constants";
import { fuseRanks } from "./fusion";
import { normalizeQuery } from "./query";
import { chunkBody, makeSnippet } from "./snippet";
import type { KnowledgeChunk, SearchHit, SearchResult } from "./types";

const clamp = (n: number, min: number, max: number) => Math.min(Math.max(Math.trunc(n), min), max);
const errMsg = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * The translations a search in `locale` covers (spec §8 step 2, plan decision 8): published, of a public article (Thai
 * published), not in a hidden category (1C decision 15); in `locale`, or for `en` the Thai one of an article without a
 * published English translation. So an article has at most one candidate, the one the Portal shows.
 */
function candidates(locale: Locale): Prisma.Sql {
  return Prisma.sql`
    SELECT t.id, t.article_id, t.locale, t.title, t.slug, t.excerpt, t.content_text
    FROM article_translations t
    JOIN articles a ON a.id = t.article_id
    LEFT JOIN categories c ON c.id = a.category_id
    WHERE t.status = 'PUBLISHED'
      AND (a.category_id IS NULL OR c.is_active)
      AND EXISTS (SELECT 1 FROM article_translations th WHERE th.article_id = t.article_id AND th.locale = 'th' AND th.status = 'PUBLISHED')
      AND (t.locale = ${locale}::"Locale"
           OR (${locale}::text = 'en' AND t.locale = 'th' AND NOT EXISTS (
                 SELECT 1 FROM article_translations e WHERE e.article_id = t.article_id AND e.locale = 'en' AND e.status = 'PUBLISHED')))`;
}

function invalidQuery(): AppError {
  return new AppError("QUERY_INVALID", "คำค้นต้องยาว 2–200 ตัวอักษร", 422);
}

interface SemanticChunk {
  articleId: string;
  translationId: string;
  locale: Locale;
  title: string;
  slug: string;
  chunkText: string;
  similarity: number;
}

/** The chunks nearest to `vector` among the candidates, at SEMANTIC_MIN_SIMILARITY or more, nearest first. */
async function nearestChunks(vector: number[], locale: Locale, limit: number): Promise<SemanticChunk[]> {
  const literal = toVectorLiteral(vector);
  // An HNSW scan stops after hnsw.ef_search (40) rows before the candidate filter; iterative scan keeps going so filtered queries keep their hits (pgvector >= 0.8).
  const rows = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL hnsw.iterative_scan = strict_order`;
    return tx.$queryRaw<
      Array<{ translation_id: string; article_id: string; locale: Locale; title: string; slug: string; chunk_text: string; similarity: number }>
    >`
      WITH cand AS (${candidates(locale)})
      SELECT ch.translation_id, ch.article_id, cand.locale::text AS locale, cand.title, cand.slug, ch.chunk_text,
             (1 - (ch.embedding <=> ${literal}::vector))::float8 AS similarity
      FROM article_chunks ch JOIN cand ON cand.id = ch.translation_id
      ORDER BY ch.embedding <=> ${literal}::vector
      LIMIT ${limit}`;
  });
  return rows
    .filter((row) => row.similarity >= SEMANTIC_MIN_SIMILARITY)
    .map((row) => ({
      articleId: row.article_id,
      translationId: row.translation_id,
      locale: row.locale,
      title: row.title,
      slug: row.slug,
      chunkText: row.chunk_text,
      similarity: row.similarity,
    }));
}

const embedQuery = (query: string) =>
  withTimeout(getAi().embed([query], "query"), QUERY_EMBED_TIMEOUT_MS, () => new Error("query embedding timed out")).then(([vector]) => vector);

/** By meaning: the best chunk of each article, best first; null when the query could not be embedded (spec §10). */
async function byMeaning(query: string, locale: Locale): Promise<SemanticChunk[] | null> {
  let vector: number[];
  try {
    vector = await embedQuery(query);
  } catch (err) {
    logger.warn("search: meaning skipped, words only", { component: "search", err: errMsg(err) });
    return null;
  }
  const best = new Map<string, SemanticChunk>();
  for (const chunk of await nearestChunks(vector, locale, CANDIDATE_LIMIT)) if (!best.has(chunk.articleId)) best.set(chunk.articleId, chunk);
  return [...best.values()];
}

/** By exact words (spec §8 step 3, plan decision 9): pg_trgm word_similarity, the title counted twice. */
async function byWords(query: string, locale: Locale): Promise<string[]> {
  const rows = await prisma.$queryRaw<Array<{ article_id: string }>>`
    WITH cand AS (${candidates(locale)}),
    scored AS (
      SELECT id, article_id,
             word_similarity(${query}::text, title) AS w_title,
             GREATEST(word_similarity(${query}::text, coalesce(excerpt, '')), word_similarity(${query}::text, content_text)) AS w_body
      FROM cand)
    SELECT article_id FROM scored
    WHERE GREATEST(w_title, w_body) >= ${LEXICAL_MIN_SIMILARITY}::float8
    ORDER BY (2 * w_title + w_body) DESC, id
    LIMIT ${CANDIDATE_LIMIT}`;
  return rows.map((row) => row.article_id);
}

async function logSearch(query: string, locale: Locale, resultCount: number): Promise<void> {
  try {
    await prisma.searchLog.create({ data: { query, locale, resultCount } });
  } catch (err) {
    logger.warn("search log not written", { component: "search", err: errMsg(err) });
  }
}

/**
 * Spec §8 searchArticles: the Portal search. Both ways run at once; the results are fused with RRF.
 * `mode: "lexical"` (spec 2 §6, suggestions under the ask form): exact words only, so typing costs no embedding
 * call, and nothing is written to the search log.
 */
export async function searchArticles(params: { query: string; locale: Locale; limit?: number; mode?: "hybrid" | "lexical" }): Promise<SearchResult> {
  const checked = normalizeQuery(params.query);
  if (!checked.ok) throw invalidQuery();
  const { query } = checked;
  const lexical = params.mode === "lexical";
  const limit = clamp(params.limit ?? RESULT_LIMIT, 1, CANDIDATE_LIMIT);
  const [meaning, words] = await Promise.all([lexical ? null : byMeaning(query, params.locale), byWords(query, params.locale)]);
  const fused = fuseRanks([(meaning ?? []).map((chunk) => chunk.articleId), words]).slice(0, limit);
  const links = await getPublicArticleLinks(params.locale, fused.map((entry) => entry.id));
  const chunkOf = new Map((meaning ?? []).map((chunk) => [chunk.articleId, chunk.chunkText]));

  const hits: SearchHit[] = fused.flatMap(({ id, score }) => {
    const link = links.get(id);
    if (!link) return [];
    const chunk = chunkOf.get(id);
    return [{ ...link, score, snippet: chunk ? makeSnippet(chunkBody(chunk)) : link.excerpt }];
  });
  if (lexical) return { query, hits, semantic: "off" };
  await logSearch(query, params.locale, hits.length);
  return { query, hits, semantic: meaning ? "ok" : "unavailable" };
}

/** Spec §8 searchKnowledge: the chunks nearest in meaning, for the chatbot of spec 3. Throws when the query cannot be embedded. */
export async function searchKnowledge(params: { query: string; locale: Locale; limit?: number }): Promise<KnowledgeChunk[]> {
  const checked = normalizeQuery(params.query);
  if (!checked.ok) throw invalidQuery();
  const limit = clamp(params.limit ?? KNOWLEDGE_DEFAULT_LIMIT, 1, KNOWLEDGE_MAX_LIMIT);
  const chunks = await nearestChunks(await embedQuery(checked.query), params.locale, limit);
  return chunks.map((chunk) => ({
    articleId: chunk.articleId,
    translationId: chunk.translationId,
    locale: chunk.locale,
    title: chunk.title,
    slug: chunk.slug,
    chunkText: chunk.chunkText,
    score: chunk.similarity,
  }));
}
