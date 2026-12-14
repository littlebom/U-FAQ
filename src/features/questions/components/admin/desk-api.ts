/** Calls to /api/v1/admin/questions/* from the desk's client components, and the message of a failed call. */

import { ApiCallError } from "@/shared/lib/http/admin-fetch";

export { adminFetch, ApiCallError } from "@/shared/lib/http/admin-fetch";

export const API = "/api/v1/admin/questions";

export const DESK_ERROR_KEYS: Record<string, string> = {
  QUESTION_CONFLICT: "desk.error.conflict",
  ASSIGNEE_INVALID: "desk.error.assignee",
  ANSWER_REQUIRED: "desk.error.answerRequired",
  VALIDATION_ERROR: "desk.error.validation",
  FORBIDDEN: "desk.error.forbidden",
  UNAUTHORIZED: "desk.error.forbidden",
  NOT_FOUND: "desk.error.notFound",
  NETWORK: "desk.error.network",
};

/** The message key to show for a failed desk call. */
export function deskErrorKey(error: unknown): string {
  return (error instanceof ApiCallError && DESK_ERROR_KEYS[error.code]) || "desk.error.generic";
}

/**
 * The answer the editor should take from a refreshed question, or null to keep what it shows. After this person's own
 * action (`force`) the server's answer always wins; otherwise a new server answer is taken only while nothing was typed
 * since the last one taken, so a refresh never puts stale text in the editor and never throws away typing.
 */
export function answerToAdopt({ server, adopted, dirty, force }: { server: string; adopted: string; dirty: boolean; force: boolean }): string | null {
  if (force) return server;
  if (dirty || server === adopted) return null;
  return server;
}

/** The approve call sends the answer only when the reviewer changed it: otherwise the server sends the stored one. */
export const approveBody = (answer: string, dirty: boolean): { answerHtml?: string } => (dirty ? { answerHtml: answer } : {});
