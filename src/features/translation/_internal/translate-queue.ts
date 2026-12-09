import "server-only";
import type { DraftStatus } from "@/features/articles/draft";
import { logger } from "@/shared/lib/infra/logger";
import { defineQueue, QueueUnavailableError, withTimeout } from "@/shared/lib/infra/queue/define-queue";
import { AppError } from "@/shared/lib/utils/errors";
import { KEEP_DONE_SEC, KEEP_FAILED_SEC, QUEUE_TIMEOUT_MS, TRANSLATE_ATTEMPTS, TRANSLATE_BACKOFF_MS } from "./constants";
import { runDraftJob, type DraftJob, type DraftOutcome } from "./draft-job";

/** spec §7 `translate-draft`. Finished jobs stay for a while: the form reads the outcome from them (plan 1E decision 8). Exported for the db tests. */
export const translateQueue = defineQueue<DraftJob>({
  name: "translate-draft",
  defaultJobOptions: {
    attempts: TRANSLATE_ATTEMPTS,
    backoff: { type: "exponential", delay: TRANSLATE_BACKOFF_MS },
    removeOnComplete: { age: KEEP_DONE_SEC, count: 500 },
    removeOnFail: { age: KEEP_FAILED_SEC, count: 500 },
  },
});

/** One job per article at a time (plan 1E decision 9). */
export const draftJobId = (articleId: string) => `translate-${articleId}`;

const unavailable = () => new AppError("QUEUE_UNAVAILABLE", "ระบบคิวงานใช้ไม่ได้ชั่วคราว กรุณาลองใหม่อีกครั้ง", 503);

/** The errors whose message this feature wrote itself, by name: they name a piece and never quote the article. */
// AiAnswerError (src/shared/lib/ai/errors.ts): a model answer cut off or empty; its message names only the reason.
const OWN_ERRORS = new Set(["TranslationError", "StaleSourceError", "AiAnswerError"]);

/**
 * What may be logged or stored in Redis about a failure (plan 1E decision 13): the message of our own errors, else only
 * the error's name with its HTTP status or its code. A provider's or the database's message could quote article text.
 */
export function safeMessage(err: unknown): string {
  if (!(err instanceof Error)) return "unknown error";
  if (OWN_ERRORS.has(err.name)) return err.message;
  const { status, code } = err as { status?: unknown; code?: unknown };
  if (typeof status === "number") return `${err.name} (status ${status})`;
  if (typeof code === "string") return `${err.name} (code ${code})`;
  return err.name;
}

/**
 * Runs a queue call with a time limit. Redis down or slow (BullMQ's connection retries for ever, so that shows as the
 * time limit) becomes 503 QUEUE_UNAVAILABLE (spec §10). Any other error is passed on, and handleApiError answers 500.
 */
async function reach<R>(work: () => Promise<R>): Promise<R> {
  try {
    return await withTimeout(work(), QUEUE_TIMEOUT_MS, () => new QueueUnavailableError(translateQueue.name));
  } catch (err) {
    if (!(err instanceof QueueUnavailableError)) throw err;
    logger.warn("translate-draft: the queue is unavailable", { component: "translation" });
    throw unavailable();
  }
}

/**
 * Queue the draft of one article. "busy" when its job already waits or runs: nothing is added. A finished job that
 * still holds the id is removed first. Without Redis the job is refused: a translation never runs in the web process.
 * `attempts` is for the db tests.
 */
export async function enqueueDraftJob(data: DraftJob, options: { attempts?: number } = {}): Promise<"queued" | "busy"> {
  const outcome = await reach(() =>
    translateQueue.enqueue(data, {
      jobName: "translate-draft",
      jobId: draftJobId(data.articleId),
      skipIfBusy: true,
      ...(options.attempts ? { jobOptions: { attempts: options.attempts } } : {}),
      inline: { unavailable },
    }),
  );
  return outcome.status === "busy" ? "busy" : "queued";
}

/** Where the article's draft job stands, read from BullMQ (plan 1E decision 8). */
export async function draftJobStatus(articleId: string): Promise<DraftStatus> {
  const queue = translateQueue.queue();
  if (!queue) throw unavailable();
  return reach<DraftStatus>(async () => {
    const job = await queue.getJob(draftJobId(articleId));
    if (!job) return { state: "idle" };
    const state = await job.getState();
    if (state === "completed") {
      const outcome = job.returnvalue as DraftOutcome | null;
      return outcome?.status === "skipped" ? { state: "failed", reason: outcome.reason } : { state: "done" };
    }
    if (state === "failed") return { state: "failed", reason: "MODEL" };
    if (state === "unknown") return { state: "idle" };
    return { state: "running" };
  });
}

export function startTranslateWorker(): void {
  translateQueue.startWorker({
    shutdownName: "translate-worker",
    // One at a time: the pieces of a draft are already sequential model calls.
    options: { concurrency: 1 },
    process: async (job) => {
      try {
        const outcome = await runDraftJob(job.data);
        logger.info("translate-draft done", { component: "translation", articleId: job.data.articleId, ...outcome });
        return outcome;
      } catch (err) {
        // BullMQ stores the message and the stack of what is thrown here in Redis: neither may carry article text.
        throw new Error(safeMessage(err));
      }
    },
    onFailed: (job, err) => {
      if (!job) return;
      const last = job.attemptsMade >= (job.opts.attempts ?? 1);
      const context = { component: "translation", articleId: job.data.articleId, attempt: job.attemptsMade, err: err.message };
      if (last) logger.error("translate-draft failed", context);
      else logger.warn("translate-draft attempt failed", context);
    },
    logs: { noRedis: ["translate worker not started: REDIS_URL is not set"], started: ["translate worker started"] },
  });
}
