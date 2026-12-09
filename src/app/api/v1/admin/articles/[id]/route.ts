import { deleteArticle, getArticle, updateArticle, updateArticleInput } from "@/features/articles/server";
import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { enqueueIndexJobs } from "@/features/search/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok, okEmpty } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Ctx) {
  try {
    await requireRole(STAFF_ROLES, request.headers);
    const { id } = await params;
    return ok(await getArticle(id));
  } catch (error) {
    return handleApiError(error);
  }
}

/** Edit, publish, unpublish, or (with `en: null`) remove the English translation. */
export async function PATCH(request: Request, { params }: Ctx) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const user = await requireRole(STAFF_ROLES, request.headers);
    const { id } = await params;
    const input = updateArticleInput.parse(await readJson(request));
    const { article, toIndex } = await updateArticle(user.id, id, input);
    await enqueueIndexJobs(toIndex);
    return ok(article);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request, { params }: Ctx) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    await requireRole(STAFF_ROLES, request.headers);
    const { id } = await params;
    await deleteArticle(id);
    return okEmpty();
  } catch (error) {
    return handleApiError(error);
  }
}
