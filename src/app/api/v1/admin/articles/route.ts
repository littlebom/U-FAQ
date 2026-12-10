import { articleListQuery, cleanQuery, createArticle, createArticleInput, listArticles } from "@/features/articles/server";
import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { enqueueIndexJobs } from "@/features/search/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok, okList } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** Articles with drafts, newest change first. Filters: status, type, categoryId (`none`: without a category), indexStatus (`NONE`, `PENDING`, `READY` or `FAILED`: an article with a translation in that state), needs (`any`, `noEnglish`, `aiDraft` or `indexFailed`: the groups of the admin home), page, perPage. */
export async function GET(request: Request) {
  try {
    await requireRole(STAFF_ROLES, request.headers);
    const query = articleListQuery.parse(cleanQuery(new URL(request.url).searchParams));
    const { data, meta } = await listArticles(query);
    return okList(data, meta);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const user = await requireRole(STAFF_ROLES, request.headers);
    const input = createArticleInput.parse(await readJson(request));
    const { article, toIndex } = await createArticle(user.id, input);
    await enqueueIndexJobs(toIndex);
    return ok(article, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
