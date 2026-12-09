import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/infra/prisma";

const TABLES = [
  "article_chunks",
  "article_translations",
  "articles",
  "category_translations",
  "categories",
  "settings",
  "ai_usage",
  "search_logs",
];

/** A 768-dimension unit vector along axis `axis`, as a pgvector literal. */
function unitVector(axis: number): string {
  return `[${Array.from({ length: 768 }, (_, i) => (i === axis ? 1 : 0)).join(",")}]`;
}

async function createThaiArticle(title: string) {
  const article = await prisma.article.create({ data: { type: "FAQ" } });
  const translation = await prisma.articleTranslation.create({
    data: {
      articleId: article.id,
      locale: "th",
      title,
      slug: `slug-${article.id}`,
      content: `<p>${title}</p>`,
      contentText: title,
      status: "PUBLISHED",
    },
  });
  return { article, translation };
}

async function insertChunk(translationId: string, articleId: string, chunkIndex: number, axis: number) {
  await prisma.$executeRaw`
    INSERT INTO article_chunks (id, translation_id, article_id, locale, chunk_index, chunk_text, content_hash, embedding, updated_at)
    VALUES (gen_random_uuid(), ${translationId}::uuid, ${articleId}::uuid, 'th'::"Locale", ${chunkIndex},
            ${`chunk ${chunkIndex}`}, ${`hash-${chunkIndex}`}, ${unitVector(axis)}::vector, now())`;
}

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(", ")} CASCADE`);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("database schema", () => {
  it("builds trigrams from Thai text (fails when the database ctype is C)", async () => {
    const rows = await prisma.$queryRaw<{ n: number }[]>`SELECT cardinality(show_trgm('รหัสผ่าน')) AS n`;
    expect(rows[0].n).toBeGreaterThan(0);
  });

  it("ranks a Thai title that contains the query above an unrelated one", async () => {
    const hit = await createThaiArticle("วิธีรีเซ็ตรหัสผ่าน");
    const miss = await createThaiArticle("ตารางเวลาเปิดทำการ");
    const rows = await prisma.$queryRaw<{ id: string; score: number }[]>`
      SELECT id, word_similarity('รหัสผ่าน', title) AS score FROM article_translations ORDER BY score DESC`;
    expect(rows[0].id).toBe(hit.translation.id);
    expect(rows[0].score).toBeGreaterThan(0.5);
    expect(rows.find((r) => r.id === miss.translation.id)!.score).toBeLessThan(0.3);
  });

  it("returns the nearest chunk by cosine distance", async () => {
    const { article, translation } = await createThaiArticle("บทความ");
    await insertChunk(translation.id, article.id, 0, 0);
    await insertChunk(translation.id, article.id, 1, 1);
    const rows = await prisma.$queryRaw<{ chunk_index: number; similarity: number }[]>`
      SELECT chunk_index, 1 - (embedding <=> ${unitVector(1)}::vector) AS similarity
      FROM article_chunks ORDER BY embedding <=> ${unitVector(1)}::vector LIMIT 1`;
    expect(rows[0].chunk_index).toBe(1);
    expect(rows[0].similarity).toBeCloseTo(1, 5);
  });

  it("has the hand-written HNSW index and the three trigram indexes", async () => {
    const rows = await prisma.$queryRaw<{ indexname: string }[]>`
      SELECT indexname FROM pg_indexes WHERE tablename IN ('article_chunks', 'article_translations')`;
    const names = rows.map((r) => r.indexname);
    expect(names).toEqual(
      expect.arrayContaining([
        "article_chunks_embedding_hnsw",
        "article_translations_title_trgm",
        "article_translations_excerpt_trgm",
        "article_translations_content_text_trgm",
      ]),
    );
  });

  it("indexes the author columns, so deleting a user does not scan the article tables", async () => {
    const rows = await prisma.$queryRaw<{ indexname: string }[]>`
      SELECT indexname FROM pg_indexes WHERE tablename IN ('articles', 'article_translations')`;
    expect(rows.map((r) => r.indexname)).toEqual(
      expect.arrayContaining(["articles_created_by_id_idx", "article_translations_updated_by_id_idx"]),
    );
  });

  it("deletes a translation's chunks with the translation", async () => {
    const { article, translation } = await createThaiArticle("บทความ");
    await insertChunk(translation.id, article.id, 0, 0);
    await prisma.articleTranslation.delete({ where: { id: translation.id } });
    const rows = await prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM article_chunks`;
    expect(Number(rows[0].n)).toBe(0);
  });

  it("refuses a second translation of the same article in the same language", async () => {
    const { article } = await createThaiArticle("บทความ");
    await expect(
      prisma.articleTranslation.create({
        data: { articleId: article.id, locale: "th", title: "ซ้ำ", slug: "another-slug", content: "" },
      }),
    ).rejects.toThrow();
  });

  it("sets an article's category to null when the category is deleted", async () => {
    const category = await prisma.category.create({ data: { slug: "general" } });
    const article = await prisma.article.create({ data: { categoryId: category.id } });
    await prisma.category.delete({ where: { id: category.id } });
    expect((await prisma.article.findUniqueOrThrow({ where: { id: article.id } })).categoryId).toBeNull();
  });
});
