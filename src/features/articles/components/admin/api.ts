/** Calls to /api/v1/admin/* from the admin client components. The browser adds the Origin header the API checks. */

export class ApiCallError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
  ) {
    super(code);
    this.name = "ApiCallError";
  }
}

type Envelope = { success?: boolean; data?: unknown; error?: { code?: string } } | null;

/** Returns `data` of the API's `{ success: true, data }`; throws ApiCallError for anything else. */
export async function adminFetch<T = void>(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiCallError("NETWORK", 0);
  }
  const json = (await response.json().catch(() => null)) as Envelope;
  if (!response.ok || !json?.success) throw new ApiCallError(json?.error?.code ?? "UNKNOWN", response.status);
  return json.data as T;
}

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
};

/** The message key to show for a failed call. */
export function errorKey(error: unknown): string {
  return (error instanceof ApiCallError && ERROR_KEYS[error.code]) || "content.error.generic";
}
