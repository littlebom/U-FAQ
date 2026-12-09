import "server-only";

/** What worker.ts starts for translation drafts: a small public module of its own, like features/search/worker.ts. */
export { startTranslateWorker } from "./_internal/translate-queue";
