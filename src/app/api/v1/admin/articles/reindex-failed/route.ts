import { requestReindexFailed } from "@/features/articles/server";
import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { enqueueIndexJobs } from "@/features/search/server";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/**
 * "ทำดัชนีที่ล้มเหลวใหม่" on the admin home (plan 1G): queue every published translation whose index FAILED. No body.
 * `queued: 0` when nothing is failed. Like the re-index of one article, a job that cannot be queued (Redis down)
 * stays PENDING and the worker's sweep picks it up.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    await requireRole(STAFF_ROLES, request.headers);
    const toIndex = await requestReindexFailed();
    await enqueueIndexJobs(toIndex, { shared: true });
    return ok({ queued: toIndex.length });
  } catch (error) {
    return handleApiError(error);
  }
}
