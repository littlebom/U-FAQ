import "server-only";
import type { Prisma } from "@/generated/prisma";
import { getAi } from "@/shared/lib/ai/provider";
import { toVectorLiteral } from "@/shared/lib/ai/vector";
import { prisma } from "@/shared/lib/infra/prisma";
import { chunkArticle, missingChunks, type ChunkDraft } from "./chunker";

export type IndexOutcome = { status: "indexed"; chunks: number; embedded: number } | { status: "skipped" } | { status: "stale" };

type Db = Prisma.TransactionClient | typeof prisma;

interface Source {
  articleId: string;
  locale: "th" | "en";
  status: "DRAFT" | "PUBLISHED";
  title: string;
  content: string;
  categoryName: string | null;
}

async function loadSource(db: Db, id: string): Promise<Source | null> {
  const row = await db.articleTranslation.findUnique({
    where: { id },
    select: {
      articleId: true,
      locale: true,
      status: true,
      title: true,
      content: true,
      article: { select: { category: { select: { translations: { select: { locale: true, name: true } } } } } },
    },
  });
  if (!row) return null;
  const names = row.article.category?.translations ?? [];
  const name = names.find((n) => n.locale === row.locale) ?? names.find((n) => n.locale === "th");
  return { articleId: row.articleId, locale: row.locale, status: row.status, title: row.title, content: row.content, categoryName: name?.name ?? null };
}

const chunksOf = (source: Source): ChunkDraft[] => chunkArticle({ categoryName: source.categoryName, title: source.title, html: source.content });
const sameChunks = (a: ChunkDraft[], b: ChunkDraft[]) => a.length === b.length && a.every((chunk, i) => chunk.contentHash === b[i].contentHash);

/**
 * Index one translation (spec §8 steps 3–5). Embeddings of chunks whose text did not change are reused (by contentHash),
 * so a save that changed nothing embeds nothing. The write happens in one transaction holding the translation's row
 * lock (saves update that row, so they wait for it), after chunking the row again: when it changed meanwhile the job
 * writes nothing ("stale") and the newer job, or the sweep, indexes it. Index columns are written with raw SQL so `updated_at` keeps meaning "last edited by a person".
 */
export async function indexTranslation(translationId: string): Promise<IndexOutcome> {
  const source = await loadSource(prisma, translationId);
  if (!source || source.status !== "PUBLISHED") return { status: "skipped" };
  const drafts = chunksOf(source);

  const existing = await prisma.$queryRaw<Array<{ content_hash: string; embedding: string }>>`
    SELECT content_hash, embedding::text AS embedding FROM article_chunks WHERE translation_id = ${translationId}::uuid`;
  const vectors = new Map(existing.map((row) => [row.content_hash, row.embedding]));
  const missing = missingChunks(drafts, new Set(vectors.keys()));
  if (missing.length > 0) {
    const embedded = await getAi().embed(missing.map((d) => d.chunkText), "document");
    missing.forEach((d, i) => vectors.set(d.contentHash, toVectorLiteral(embedded[i])));
  }

  return prisma.$transaction(
    async (tx): Promise<IndexOutcome> => {
      await tx.$queryRaw`SELECT id FROM article_translations WHERE id = ${translationId}::uuid FOR UPDATE`;
      const current = await loadSource(tx, translationId);
      if (!current || current.status !== "PUBLISHED") return { status: "skipped" };
      if (!sameChunks(chunksOf(current), drafts)) return { status: "stale" };

      await tx.$executeRaw`DELETE FROM article_chunks WHERE translation_id = ${translationId}::uuid`;
      for (const d of drafts) {
        await tx.$executeRaw`
          INSERT INTO article_chunks (id, translation_id, article_id, locale, chunk_index, chunk_text, content_hash, embedding, created_at, updated_at)
          VALUES (gen_random_uuid(), ${translationId}::uuid, ${current.articleId}::uuid, ${current.locale}::"Locale", ${d.chunkIndex},
                  ${d.chunkText}, ${d.contentHash}, ${vectors.get(d.contentHash)!}::vector, now(), now())`;
      }
      await tx.$executeRaw`
        UPDATE article_translations SET index_status = 'READY', index_error = NULL, indexed_at = now() WHERE id = ${translationId}::uuid`;
      return { status: "indexed", chunks: drafts.length, embedded: missing.length };
    },
    { timeout: 30_000 },
  );
}

/** After the last attempt (spec §8 step 6): FAILED with the error; the old chunks stay. Only a translation still waiting is touched. */
export async function markIndexFailed(translationId: string, error: unknown): Promise<void> {
  const message = (error instanceof Error ? error.message : String(error)).slice(0, 500);
  await prisma.$executeRaw`
    UPDATE article_translations SET index_status = 'FAILED', index_error = ${message}
    WHERE id = ${translationId}::uuid AND status = 'PUBLISHED' AND index_status = 'PENDING'`;
}

/** Published translations that have waited for the index since before `before` (spec §7 sweep-pending-index). */
export async function findPendingIds(before: Date): Promise<string[]> {
  const rows = await prisma.articleTranslation.findMany({
    where: { status: "PUBLISHED", indexStatus: "PENDING", updatedAt: { lt: before } },
    select: { id: true },
    orderBy: { updatedAt: "asc" },
    take: 500,
  });
  return rows.map((row) => row.id);
}
