import "server-only";

/**
 * What worker.ts starts for auth: a small public module of its own, so the worker process never loads server.ts, whose
 * page guards reach next/navigation.
 */
export { startMagicLinkWorker } from "./_internal/magic-link-queue";
