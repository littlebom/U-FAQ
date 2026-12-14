import "server-only";
import { createArticle, sanitizeHtml, type CreateArticleInput, type SavedArticle } from "@/features/articles/server";
import type { CurrentUser } from "@/features/auth/server";
import type { Prisma } from "@/generated/prisma";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { errors } from "@/shared/lib/utils/errors";
import { alreadyConverted, conflict } from "./errors";
import { canConvert, canSeeQuestion } from "./visibility";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * What an FAQ article may start from: the subject and the answer, never the question's body, the asker or the
 * attachments (plan 2D, global constraints). `categoryId` is null when the question's category is gone or inactive.
 */
export interface ConvertSource {
  questionId: string;
  number: number;
  title: string;
  categoryId: string | null;
  answerHtml: string;
}

/**
 * The question to convert, checked in the order of plan 2D decision 5: 404 when it does not exist or this person may
 * not see it, 409 when it is not ANSWERED, 403 when they may see it but not convert it, 409 when it has its article.
 */
async function loadForConvert(user: CurrentUser, id: string) {
  if (!UUID.test(id)) throw errors.notFound();
  const row = await prisma.question.findUnique({
    where: { id },
    select: {
      id: true,
      number: true,
      title: true,
      status: true,
      assignedToId: true,
      answeredById: true,
      answerHtml: true,
      categoryId: true,
      category: { select: { isActive: true } },
      articles: { select: { id: true }, take: 1 },
    },
  });
  if (!row || !canSeeQuestion(user, row)) throw errors.notFound();
  if (row.status !== "ANSWERED") throw conflict();
  if (!canConvert(user, row)) throw errors.forbidden();
  if (row.articles.length > 0) throw alreadyConverted();
  return row;
}

/** What /admin/articles/new?fromQuestion= fills the form with. */
export async function getConvertSource(user: CurrentUser, id: string): Promise<ConvertSource> {
  const row = await loadForConvert(user, id);
  return {
    questionId: row.id,
    number: row.number,
    title: row.title,
    categoryId: row.category?.isActive ? row.categoryId : null,
    answerHtml: sanitizeHtml(row.answerHtml ?? ""),
  };
}

/**
 * Make the question's FAQ article, always a draft (plan 2D decision 7), once (decision 6). Inside the article's own
 * transaction the question row is locked, still ANSWERED, and pointed at by this article only; a second conversion at
 * the same moment waits on the lock, sees two articles and rolls back with 409 ALREADY_CONVERTED.
 */
export async function convertQuestion(user: CurrentUser, id: string, input: CreateArticleInput): Promise<SavedArticle> {
  await loadForConvert(user, id);
  const draft: CreateArticleInput = {
    ...input,
    th: { ...input.th, status: "DRAFT" },
    en: input.en ? { ...input.en, status: "DRAFT" } : null,
  };
  const within = async (tx: Prisma.TransactionClient) => {
    // FOR NO KEY UPDATE, not FOR UPDATE: the article's foreign key already holds FOR KEY SHARE on this row, and two
    // conversions each holding that while asking FOR UPDATE deadlock. NO KEY UPDATE ignores KEY SHARE yet waits for
    // another NO KEY UPDATE, the lock every desk status change (an UPDATE of non-key columns) takes too.
    const [locked] = await tx.$queryRaw<Array<{ status: string }>>`SELECT status FROM questions WHERE id = ${id}::uuid FOR NO KEY UPDATE`;
    if (!locked) throw errors.notFound();
    if (locked.status !== "ANSWERED") throw conflict();
    if ((await tx.article.count({ where: { sourceQuestionId: id } })) !== 1) throw alreadyConverted();
    await tx.questionEvent.create({ data: { questionId: id, type: "CONVERTED", actorId: user.id } });
  };
  const saved = await createArticle(user.id, draft, { sourceQuestionId: id, within });
  logger.info("question converted", { component: "questions", questionId: id, articleId: saved.article.id, actorId: user.id });
  return saved;
}
