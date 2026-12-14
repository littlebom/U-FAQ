/** Spec 2 §9 and §11: every number of the question system, in this one file. */
export const TITLE_MIN = 5;
export const TITLE_MAX = 200;
export const BODY_MIN = 10;
export const BODY_MAX = 5000;
export const NAME_MAX = 100;

export const MAX_FILES = 3;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
/** The whole multipart request: three files and the text fields. Checked against Content-Length before reading. */
export const MAX_REQUEST_BYTES = 17 * 1024 * 1024;
export const FILE_NAME_MAX = 150;

export const SUGGEST_MIN_CHARS = 3;
export const SUGGEST_LIMIT = 5;
export const SUGGEST_DEBOUNCE_MS = 400;

/** An unverified question is deleted after this many days (spec 2 §10). */
export const UNVERIFIED_DAYS = 7;
export const SWEEP_UNVERIFIED_EVERY_MS = 24 * 60 * 60_000;

/**
 * An asker's email still "sending" (PENDING) this long after it was queued is taken as lost (spec 2 §10): the desk may
 * send it again. It covers the jobs whose outcome is never reported (stalled past BullMQ's limit, a worker that is down).
 */
export const EMAIL_PENDING_STALE_MS = 10 * 60_000;

export const QUESTION_LIMITS = {
  /** every send, valid or not, before the form is read: protects the server, not the desk */
  askAttempt: { limit: 20, windowSec: 600 },
  askPerIp: { limit: 5, windowSec: 3600 },
  askPerEmail: { limit: 3, windowSec: 3600 },
  suggest: { limit: 30, windowSec: 60 },
  link: { limit: 10, windowSec: 60 },
} as const;
