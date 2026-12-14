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
