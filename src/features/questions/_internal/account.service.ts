import "server-only";
import { asLocale } from "@/shared/lib/i18n/config";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { getAskerQuestion, openAttachment } from "./ask.service";
import { askerStatus, type AskerQuestion, type AskerStatus } from "./asker-view";
import { accountQuestionUrl, notifyQuestionOpen } from "./notify";
import { transition } from "./transitions";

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
 * Bind to the account every question asked from its address without signing in, and confirm the unconfirmed ones
 * (plan 2D, Decisions 1 and 2). Only a proven address claims anything. A confirmed question goes through
 * `transition("verify")` with a guarded update and its VERIFIED event in one transaction, then the desk and the asker
 * are told, the asker with the account page. Never throws for "nothing to do"; safe to call at every sign-in.
 */
export async function claimQuestions(user: { id: string }): Promise<{ bound: number; verified: number }> {
  const account = await prisma.user.findUnique({ where: { id: user.id }, select: { email: true, emailVerified: true } });
  if (!account || !account.emailVerified) return { bound: 0, verified: 0 };
  const address = account.email.toLowerCase();

  const bound = (await prisma.question.updateMany({ where: { userId: null, askerEmail: address }, data: { userId: user.id } })).count;

  const pending = await prisma.question.findMany({
    where: { userId: user.id, status: "PENDING_VERIFY" },
    select: { id: true, number: true, title: true, locale: true, askerEmail: true, status: true, assignedToId: true },
  });
  let verified = 0;
  for (const row of pending) {
    if (!transition(row, "verify", null, { answerReview: false }).ok) continue;
    const changed = await prisma.$transaction(async (tx) => {
      // The status is checked again in the UPDATE itself: of two claims (or a claim and a click on the link), one wins.
      const { count } = await tx.question.updateMany({ where: { id: row.id, status: "PENDING_VERIFY" }, data: { status: "OPEN", verifiedAt: new Date() } });
      if (count === 1) await tx.questionEvent.create({ data: { questionId: row.id, type: "VERIFIED" } });
      return count === 1;
    });
    if (!changed) continue;
    verified += 1;
    const locale = asLocale(row.locale);
    await notifyQuestionOpen({ ...row, locale }, accountQuestionUrl(locale, row.id));
  }

  if (bound > 0 || verified > 0) logger.info("questions claimed", { component: "questions", userId: user.id, bound, verified });
  return { bound, verified };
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

/** One attachment of one of the account's questions, for a download; null otherwise. */
export async function openMyAttachment(userId: string, questionId: string, attachmentId: string) {
  if (!UUID.test(attachmentId) || !(await owns(userId, questionId))) return null;
  return openAttachment(questionId, attachmentId);
}
