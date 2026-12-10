import "server-only";

/**
 * What worker.ts and scripts start for search: a small public module of its own, so the worker process never loads the
 * Portal components (next/link) that server.ts carries.
 */
export { rebuildIndex, runIndexJob, startIndexSweep, startIndexWorker } from "./_internal/index-queue";
