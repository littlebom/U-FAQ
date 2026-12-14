import "server-only";
import { setEmailOutcomeHandler } from "@/shared/lib/email/email.queue";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";

/**
 * What became of the email owed to the asker (spec 2 §10). "sent" is true news whenever it comes: it moves PENDING, and
 * FAILED too (a job reported failed whose send did go through, or a resend's job). "failed" moves only PENDING: a
 * resend queued after an old job's late failure is not overwritten by it, and a SENT is never undone.
 */
export async function recordAnswerEmail(questionId: string, outcome: "sent" | "failed"): Promise<void> {
  if (outcome === "sent") {
    await prisma.question.updateMany({
      where: { id: questionId, answerEmailStatus: { in: ["PENDING", "FAILED"] } },
      data: { answerEmailStatus: "SENT" },
    });
    return;
  }
  const changed = await prisma.$transaction(async (tx) => {
    const { count } = await tx.question.updateMany({ where: { id: questionId, answerEmailStatus: "PENDING" }, data: { answerEmailStatus: "FAILED" } });
    if (count === 1) await tx.questionEvent.create({ data: { questionId, type: "EMAIL_FAILED" } });
    return count === 1;
  });
  if (changed) logger.warn("asker email failed", { component: "questions", questionId });
}

let registered = false;

/** Listen for the outcome of asker emails. Called by the desk service (web) and by the worker; safe to call again. */
export function registerAnswerEmailStatus(): void {
  if (registered) return;
  registered = true;
  setEmailOutcomeHandler((job, outcome) => (job.questionId ? recordAnswerEmail(job.questionId, outcome) : undefined));
}
