import { createArticleInput } from "@/features/articles/server";
import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { convertQuestion } from "@/features/questions/server";
import { enqueueIndexJobs } from "@/features/search/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Plan 2D decisions 5–8: an answered question becomes a draft FAQ article, once. The body is the article form's, as
 * for POST /api/v1/admin/articles; the article is always saved as a draft and points at the question.
 */
export async function POST(request: Request, { params }: Ctx) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const user = await requireRole(STAFF_ROLES, request.headers);
    const { id } = await params;
    const input = createArticleInput.parse(await readJson(request));
    const { article, toIndex } = await convertQuestion(user, id, input);
    await enqueueIndexJobs(toIndex);
    return ok(article, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
