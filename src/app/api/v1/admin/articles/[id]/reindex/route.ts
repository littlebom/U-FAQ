import { requestReindex } from "@/features/articles/server";
import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { enqueueIndexJobs } from "@/features/search/server";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

type Ctx = { params: Promise<{ id: string }> };

/** Spec §8 "ทำดัชนีใหม่": queue the article's published translations. No body. */
export async function POST(request: Request, { params }: Ctx) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    await requireRole(STAFF_ROLES, request.headers);
    const { id } = await params;
    const toIndex = await requestReindex(id);
    await enqueueIndexJobs(toIndex, { shared: true });
    return ok({ queued: toIndex.length });
  } catch (error) {
    return handleApiError(error);
  }
}
