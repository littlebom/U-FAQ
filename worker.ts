/**
 * The worker process: runs every BullMQ worker of the app. Start with `npm run worker`.
 *
 * Everything that reads the environment is imported dynamically, after loadEnvConfig: a static import of redis.ts would
 * read REDIS_URL before .env is loaded.
 */
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");

async function main() {
  const { validateEnv } = await import("@/shared/lib/env");
  validateEnv();
  const { validateAuthEnv } = await import("@/features/auth/env");
  validateAuthEnv();

  const { logger } = await import("@/shared/lib/infra/logger");
  const { runShutdownHooks } = await import("@/shared/lib/infra/shutdown");
  const { startEmailWorker } = await import("@/shared/lib/email/email.queue");
  const { startMagicLinkWorker } = await import("@/features/auth/worker");
  const { startIndexSweep, startIndexWorker } = await import("@/features/search/worker");
  const { startTranslateWorker } = await import("@/features/translation/worker");
  const { registerAnswerEmailStatus, startQuestionSweep } = await import("@/features/questions/worker");
  const { startChatSweep } = await import("@/features/chat/worker");

  registerAnswerEmailStatus();
  startEmailWorker();
  startMagicLinkWorker();
  startIndexWorker();
  startIndexSweep();
  startTranslateWorker();
  startQuestionSweep();
  startChatSweep();
  logger.info("worker ready", { component: "worker" });

  let stopping = false;
  const stop = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    const result = await runShutdownHooks(25_000);
    logger.info("worker stopped", { component: "worker", signal, ...result });
    process.exit(result.failed.length + result.timedOut.length > 0 ? 1 : 0);
  };
  process.on("SIGTERM", () => void stop("SIGTERM"));
  process.on("SIGINT", () => void stop("SIGINT"));
}

main().catch((err: unknown) => {
  console.error("worker failed to start:", err instanceof Error ? err.message : err);
  process.exit(1);
});
