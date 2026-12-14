import "server-only";

/**
 * What the translation feature uses of articles (plan 1E decision 15): a small public module of its own, so the worker
 * process, which runs the translate-draft job, never loads the Portal components (next/link) that server.ts carries.
 */
export {
  loadDraftSource,
  saveEnglishDraft,
  StaleSourceError,
  type DraftSource,
  type DraftText,
  type DraftWrite,
} from "./_internal/draft.service";
export { sanitizeHtml, toPlainText } from "./_internal/html";
export { draftBlock, type DraftBlock } from "./_internal/rules";
export type { DraftFailure, DraftStatus } from "./_internal/types";
