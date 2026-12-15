import "server-only";

/** What worker.ts starts for the chatbot: a module of its own, so the worker never loads the Portal components. */
export { startChatSweep } from "./_internal/sweep";
