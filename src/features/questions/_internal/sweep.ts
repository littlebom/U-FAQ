import "server-only";
import { logger } from "@/shared/lib/infra/logger";
import { defineSchedule } from "@/shared/lib/infra/queue/define-queue";
import { sweepUnverifiedQuestions } from "./cleanup";
import { SWEEP_UNVERIFIED_EVERY_MS } from "./constants";

const sweep = defineSchedule({
  name: "sweep-unverified-questions",
  everyMs: SWEEP_UNVERIFIED_EVERY_MS,
  tickJobId: "sweep-unverified-questions",
  keep: 10,
  shutdownName: "question-sweep",
  component: "questions",
  label: "sweep-unverified-questions",
  run: () => sweepUnverifiedQuestions(),
});

/** Once a day, plus one run now: what expired while the worker was down is removed at start (spec 2 §10). */
export function startQuestionSweep(): void {
  sweep.start();
  void sweepUnverifiedQuestions().catch((err: unknown) =>
    logger.error("sweep-unverified-questions failed", { component: "questions", err: err instanceof Error ? err.name : typeof err }),
  );
}
