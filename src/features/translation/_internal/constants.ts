/** Plan 1E: the tuning numbers of translation drafts, in this one file. */

/**
 * Longest HTML segment sent to the model in one call, in characters. The provider interface has no tokenizer; Thai is
 * at most about one token per character, so 6,000 characters stay under an 8,192-token answer.
 */
export const SEGMENT_MAX_CHARS = 6000;
/** article_translations.title and .excerpt are VARCHAR(500). */
export const TITLE_MAX_CHARS = 500;
export const EXCERPT_MAX_CHARS = 500;
/** Calls for one piece before the job attempt fails: the first and one more (SRC translate-caption.service.ts). */
export const PIECE_TRIES = 2;
/** Attempts of one translate-draft job, with exponential back-off from TRANSLATE_BACKOFF_MS (spec §7). */
export const TRANSLATE_ATTEMPTS = 3;
export const TRANSLATE_BACKOFF_MS = 10_000;
/** How long a request or a status read waits for Redis before it answers QUEUE_UNAVAILABLE (spec §10). */
export const QUEUE_TIMEOUT_MS = 3000;
/** How long a finished job stays readable by the form: a written draft for an hour, a failure for a day. */
export const KEEP_DONE_SEC = 3600;
export const KEEP_FAILED_SEC = 86_400;
