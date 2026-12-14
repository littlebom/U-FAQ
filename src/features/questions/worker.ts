import "server-only";

/** What worker.ts starts for questions: a module of its own, so the worker never loads the Portal components. */
export { startQuestionSweep } from "./_internal/sweep";
