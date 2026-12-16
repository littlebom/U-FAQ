import "server-only";
import { asLocale } from "@/shared/lib/i18n/config";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { getAskerQuestion, openAttachment, refOfQuestion } from "./ask.service";
import { askerStatus, type AskerQuestion, type AskerStatus } from "./asker-view";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MY_QUESTIONS_PAGE_SIZE = 20;

/** One row of "คำถามของฉัน": what the asker may see of a question in a list. */
export interface MyQuestionRow {
  id: string;
  number: number;
  title: string;
  locale: "th" | "en";
  status: AskerStatus;
  createdAt: string;
  answeredAt: string | null;
}

/**
 * Bind to the account every question asked from its address without signing in (plan 2D, Decision 1). Only a proven
 * address claims anything. A claim binds and nothing else: signing in proves the address, not that this person wrote the
 * question, so an unconfirmed question stays PENDING_VERIFY until its owner presses the confirm button (final review, F2).
 * Never throws for "nothing to do"; safe to call at every sign-in.
 */
export async function claimQuestions(user: { id: string }): Promise<{ bound: number }> {
  const account = await prisma.user.findUnique({ where: { id: user.id }, select: { email: true, emailVerified: true } });
  if (!account || !account.emailVerified) return { bound: 0 };
  const address = account.email.toLowerCase();

  // Raw SQL, not updateMany: Prisma's @updatedAt would move `updated_at`, the desk's version token for approve and return
  // and the clock of the stale-PENDING rule. A bind is not a change anyone on the desk made (final review, F1).
  const bound = await prisma.$executeRaw`UPDATE questions SET user_id = ${user.id}::uuid WHERE user_id IS NULL AND asker_email = ${address}`;

  if (bound > 0) logger.info("questions claimed", { component: "questions", userId: user.id, bound });
  return { bound };
}

/** The account's questions, newest first, one page of MY_QUESTIONS_PAGE_SIZE. */
export async function listMyQuestions(
  userId: string,
  page: number,
): Promise<{ data: MyQuestionRow[]; meta: { page: number; perPage: number; total: number; totalPages: number } }> {
  const current = Number.isInteger(page) && page > 0 ? page : 1;
  const where = { userId };
  const [rows, total] = await Promise.all([
    prisma.question.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (current - 1) * MY_QUESTIONS_PAGE_SIZE,
      take: MY_QUESTIONS_PAGE_SIZE,
      select: { id: true, number: true, title: true, locale: true, status: true, createdAt: true, answeredAt: true },
    }),
    prisma.question.count({ where }),
  ]);
  return {
    data: rows.map((row) => ({
      id: row.id,
      number: row.number,
      title: row.title,
      locale: asLocale(row.locale),
      status: askerStatus(row.status),
      createdAt: row.createdAt.toISOString(),
      answeredAt: row.status === "ANSWERED" && row.answeredAt ? row.answeredAt.toISOString() : null,
    })),
    meta: { page: current, perPage: MY_QUESTIONS_PAGE_SIZE, total, totalPages: Math.max(1, Math.ceil(total / MY_QUESTIONS_PAGE_SIZE)) },
  };
}

/** How many of the account's questions are answered: what "คำถามของฉัน" shows with the "answered" chip. */
export async function countMyAnsweredQuestions(userId: string): Promise<number> {
  return prisma.question.count({ where: { userId, status: "ANSWERED" } });
}

/** True when the question exists and is bound to this account. A malformed id is never sent to Postgres. */
async function owns(userId: string, id: string): Promise<boolean> {
  if (!UUID.test(id)) return false;
  return (await prisma.question.findFirst({ where: { id, userId }, select: { id: true } })) !== null;
}

/** One of the account's questions as its asker sees it; null when it is not theirs, does not exist, or the id is malformed. */
export async function getMyQuestion(userId: string, id: string): Promise<AskerQuestion | null> {
  if (!(await owns(userId, id))) return null;
  return getAskerQuestion(id);
}

/**
 * The signed ref of one of the account's questions, for its owner's confirm button on the account page (the same POST
 * as the link page); null when it is not theirs, does not exist, or the id is malformed. Never sent to the browser for
 * anyone but the owner.
 */
export async function getMyQuestionRef(userId: string, id: string): Promise<string | null> {
  if (!(await owns(userId, id))) return null;
  return refOfQuestion(id);
}

/** One attachment of one of the account's questions, for a download; null otherwise. */
export async function openMyAttachment(userId: string, questionId: string, attachmentId: string) {
  if (!UUID.test(attachmentId) || !(await owns(userId, questionId))) return null;
  return openAttachment(questionId, attachmentId);
}
