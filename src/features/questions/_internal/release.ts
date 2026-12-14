import "server-only";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { notifyDesk } from "./notify";
import { transition } from "./transitions";

/**
 * A member of staff left the desk (account closed, lowered to USER, or about to be deleted): what they were answering
 * goes back to OPEN for a supervisor to hand out again (spec 2 §5). The draft stays. Questions in review stay where
 * they are: a supervisor already has them. The desk is told; the asker is not.
 */
export async function releaseQuestionsOf(userId: string): Promise<number> {
  const released = await prisma.$transaction(async (tx) => {
    const rows = await tx.question.findMany({
      where: { assignedToId: userId, status: "ASSIGNED" },
      select: { id: true, number: true, title: true, status: true, assignedToId: true },
    });
    const done: Array<{ id: string; number: number; title: string }> = [];
    for (const row of rows) {
      // The state rules decide here too (spec 2 §5): only the system unassigns, only from ASSIGNED.
      const move = transition(row, "unassign", "system", { answerReview: false });
      if (!move.ok) continue;
      const { count } = await tx.question.updateMany({
        where: { id: row.id, status: "ASSIGNED", assignedToId: userId },
        data: { status: move.next, assignedToId: null, assignedById: null, assignedAt: null },
      });
      if (count === 1) {
        await tx.questionEvent.create({ data: { questionId: row.id, type: "UNASSIGNED" } });
        done.push({ id: row.id, number: row.number, title: row.title });
      }
    }
    return done;
  });
  for (const question of released) await notifyDesk("question-new", question);
  if (released.length > 0) logger.info("questions released", { component: "questions", userId, released: released.length });
  return released.length;
}
