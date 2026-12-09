import "server-only";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { defineQueue, defineSchedule } from "@/shared/lib/infra/queue/define-queue";
import { INDEX_ATTEMPTS, SWEEP_EVERY_MS, SWEEP_MIN_AGE_MS } from "./constants";
import { findPendingIds, indexTranslation, markIndexFailed, type IndexOutcome } from "./index.service";

type IndexJob = { translationId: string };

const errMsg = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** spec §7 `index-translation`. Exported for the db tests. */
export const indexQueue = defineQueue<IndexJob>({
  name: "index-translation",
  defaultJobOptions: { attempts: INDEX_ATTEMPTS, backoff: { type: "exponential", delay: 10_000 }, removeOnComplete: 200, removeOnFail: 500 },
  inlineGlobalKey: "__ufaqIndexInline",
});

export async function runIndexJob(translationId: string): Promise<IndexOutcome> {
  const outcome = await indexTranslation(translationId);
  logger.info("index-translation done", { component: "search", translationId, ...outcome });
  return outcome;
}

function failed(translationId: string, err: unknown): void {
  logger.error("index-translation failed", { component: "search", translationId, err: errMsg(err) });
  void markIndexFailed(translationId, err).catch((e: unknown) =>
    logger.error("index-translation: could not mark FAILED", { component: "search", translationId, err: errMsg(e) }),
  );
}

function enqueueOne(translationId: string, jobId?: string) {
  return indexQueue.enqueue(
    { translationId },
    {
      jobName: "index-translation",
      ...(jobId ? { jobId, skipIfBusy: true } : {}),
      inline: { key: `index-${translationId}`, run: () => runIndexJob(translationId), onError: (err) => failed(translationId, err) },
    },
  );
}

/**
 * Queue the index of each translation, after its save has committed (spec §8 step 2). Never throws: on the first failure
 * (Redis down) it stops and logs, and the rest stay PENDING for the sweep. Save jobs carry no job id, so a save made while
 * a job runs still gets its own. `shared: true` (re-index, rebuild) uses the sweep's job id instead, so the sweep does not
 * queue the same translation a second time (plan decision 5).
 */
export async function enqueueIndexJobs(ids: readonly string[], options: { shared?: boolean } = {}): Promise<void> {
  for (let index = 0; index < ids.length; index++) {
    const translationId = ids[index];
    try {
      await enqueueOne(translationId, options.shared ? `sweep-${translationId}` : undefined);
    } catch (err) {
      logger.warn("index-translation not queued; the sweep will queue it", { component: "search", left: ids.length - index, err: errMsg(err) });
      return;
    }
  }
}

export function startIndexWorker(): void {
  indexQueue.startWorker({
    shutdownName: "index-worker",
    options: { concurrency: 2 },
    process: (job) => runIndexJob(job.data.translationId),
    onFailed: (job, err) => {
      if (!job) return;
      if (job.attemptsMade >= (job.opts.attempts ?? 1)) failed(job.data.translationId, err);
      else logger.warn("index-translation attempt failed", { component: "search", translationId: job.data.translationId, attempt: job.attemptsMade, err: err.message });
    },
    logs: { noRedis: ["index worker not started: REDIS_URL is not set"], started: ["index worker started"] },
  });
}

/** spec §7 `sweep-pending-index`: queue what has waited over five minutes. One job per translation (`sweep-<id>`). */
export async function sweepPendingIndex(now = new Date()): Promise<number> {
  let queued = 0;
  for (const id of await findPendingIds(new Date(now.getTime() - SWEEP_MIN_AGE_MS))) {
    const outcome = await enqueueOne(id, `sweep-${id}`);
    if (outcome.status !== "busy") queued++;
  }
  return queued;
}

const sweep = defineSchedule({
  name: "sweep-pending-index",
  everyMs: SWEEP_EVERY_MS,
  tickJobId: "sweep-pending-index",
  keep: 10,
  shutdownName: "index-sweep",
  component: "search",
  label: "sweep-pending-index",
  run: () => sweepPendingIndex(),
});

/** The 10-minute sweep, plus one run now: what waited while the worker was down (or since plan 1C) is queued at start. */
export function startIndexSweep(): void {
  sweep.start();
  void sweepPendingIndex().catch((err: unknown) => logger.error("sweep-pending-index failed", { component: "search", err: errMsg(err) }));
}

/** `npm run index:rebuild` (plan decision 7): drop every chunk, mark every published translation PENDING, queue them all. */
export async function rebuildIndex(): Promise<number> {
  const ids = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`DELETE FROM article_chunks`;
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      UPDATE article_translations SET index_status = 'PENDING', index_error = NULL, indexed_at = NULL
      WHERE status = 'PUBLISHED' RETURNING id`;
    return rows.map((row) => row.id);
  });
  await enqueueIndexJobs(ids, { shared: true });
  return ids.length;
}
