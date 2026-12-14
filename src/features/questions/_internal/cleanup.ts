import "server-only";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { getFileStore } from "@/shared/lib/storage";
import { UNVERIFIED_DAYS } from "./constants";

/** Remove stored files. Never throws: a file that stays behind is logged (by count only) and harms nobody. */
export async function removeFiles(keys: readonly string[]): Promise<void> {
  const store = getFileStore();
  const results = await Promise.allSettled(keys.map((key) => store.delete(key)));
  const failed = results.filter((result) => result.status === "rejected").length;
  if (failed > 0) logger.error("question files not removed", { component: "questions", failed });
}

/** Delete questions with everything that hangs on them: rows by cascade, then the files on disk (spec 2 §9). */
export async function deleteQuestions(ids: readonly string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const files = await prisma.questionAttachment.findMany({ where: { questionId: { in: [...ids] } }, select: { storageKey: true } });
  const { count } = await prisma.question.deleteMany({ where: { id: { in: [...ids] } } });
  await removeFiles(files.map((file) => file.storageKey));
  return count;
}

/**
 * Delete every question of an account, with its files (spec 2 §9, §11): called before the account row is deleted, since
 * the database cascade alone would leave the files on disk. When the account's address is proven, the questions asked
 * from that address without signing in go too, bound or not (plan 2D, Decision 4).
 */
export async function deleteQuestionsOfUser(userId: string): Promise<number> {
  const account = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, emailVerified: true } });
  const sameAddress = account?.emailVerified ? [{ userId: null, askerEmail: account.email.toLowerCase() }] : [];
  const rows = await prisma.question.findMany({ where: { OR: [{ userId }, ...sameAddress] }, select: { id: true } });
  const count = await deleteQuestions(rows.map((row) => row.id));
  if (count > 0) logger.info("questions of a deleted account removed", { component: "questions", deleted: count });
  return count;
}

/**
 * The daily job `sweep-unverified-questions` (spec 2 §10): unconfirmed questions older than seven days, with their files.
 * One transaction locks the candidate rows (`FOR UPDATE SKIP LOCKED`), so a confirmation cannot slip in between the
 * read and the delete: one in flight keeps its row (skipped), one that comes later waits and then finds no row. Only
 * the files of rows really deleted are removed, after the commit.
 */
export async function sweepUnverifiedQuestions(now: Date = new Date()): Promise<number> {
  const before = new Date(now.getTime() - UNVERIFIED_DAYS * 24 * 60 * 60_000);
  const { count, keys } = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM questions WHERE status = 'PENDING_VERIFY' AND created_at < ${before} FOR UPDATE SKIP LOCKED`;
    if (rows.length === 0) return { count: 0, keys: [] as string[] };
    const ids = rows.map((row) => row.id);
    const files = await tx.questionAttachment.findMany({ where: { questionId: { in: ids } }, select: { storageKey: true } });
    const { count } = await tx.question.deleteMany({ where: { id: { in: ids }, status: "PENDING_VERIFY" } });
    return { count, keys: files.map((file) => file.storageKey) };
  });
  await removeFiles(keys);
  if (count > 0) logger.info("unverified questions swept", { component: "questions", deleted: count });
  return count;
}
