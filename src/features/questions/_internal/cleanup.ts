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

/** The daily job `sweep-unverified-questions` (spec 2 §10): unconfirmed questions older than seven days, with their files. */
export async function sweepUnverifiedQuestions(now: Date = new Date()): Promise<number> {
  const before = new Date(now.getTime() - UNVERIFIED_DAYS * 24 * 60 * 60_000);
  const rows = await prisma.question.findMany({ where: { status: "PENDING_VERIFY", createdAt: { lt: before } }, select: { id: true } });
  const deleted = await deleteQuestions(rows.map((row) => row.id));
  if (deleted > 0) logger.info("unverified questions swept", { component: "questions", deleted });
  return deleted;
}
