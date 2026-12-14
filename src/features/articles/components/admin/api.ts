/** Calls to /api/v1/admin/* from the admin client components. The browser adds the Origin header the API checks. */

import { adminFetch, ApiCallError } from "@/shared/lib/http/admin-fetch";

export { adminFetch, ApiCallError };

const ERROR_KEYS: Record<string, string> = {
  SLUG_TAKEN: "content.error.slugTaken",
  REORDER_MISMATCH: "content.error.reorderMismatch",
  EN_NEEDS_TH_PUBLISHED: "content.error.enNeedsTh",
  CONTENT_REQUIRED: "content.error.contentRequired",
  CATEGORY_NOT_FOUND: "content.error.categoryNotFound",
  VALIDATION_ERROR: "content.error.validation",
  UNAUTHORIZED: "content.error.forbidden",
  FORBIDDEN: "content.error.forbidden",
  NOT_FOUND: "content.error.notFound",
  SAVE_CONFLICT: "content.error.saveConflict",
  BAD_REQUEST: "content.error.badRequest",
  NETWORK: "content.error.network",
  NOTHING_TO_INDEX: "content.error.nothingToIndex",
  QUEUE_UNAVAILABLE: "content.error.queueUnavailable",
  TH_CONTENT_REQUIRED: "content.error.thContentRequired",
  EN_PUBLISHED: "content.error.enPublished",
  EN_EXISTS: "content.error.enExists",
  AI_DRAFT_NEEDS_REVIEW: "content.error.aiDraftNeedsReview",
  // From the convert route of the questions feature (an article form seeded from a question).
  ALREADY_CONVERTED: "content.error.alreadyConverted",
  QUESTION_CONFLICT: "content.error.saveConflict",
};

/** The message key to show for a failed call. */
export function errorKey(error: unknown): string {
  return (error instanceof ApiCallError && ERROR_KEYS[error.code]) || "content.error.generic";
}
