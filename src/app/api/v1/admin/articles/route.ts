import { articleListQuery, cleanQuery, createArticle, createArticleInput, listArticles, type CreateArticleInput } from "@/features/articles/server";
import { QUESTION_MANAGER_ROLES, requireRole, STAFF_ROLES } from "@/features/auth/server";
import { getChatDraftSource } from "@/features/chat/server";
import { enqueueIndexJobs } from "@/features/search/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok, okList } from "@/shared/lib/utils/api-response";
import { errors, handleApiError } from "@/shared/lib/utils/errors";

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

/**
 * A new article. With `?fromChat=<turnId>` (the first save of /admin/articles/new?fromChat=, plan 3C decision 5) it was
 * started from a question the chatbot could not answer: SUPERVISOR and ADMIN only, checked before the turn is read (403
 * to STAFF whether or not it exists); a turn that does not exist or was answered is 404, as on the page; and every
 * language is saved as DRAFT whatever the body says, because the title is the asker's own words. Nothing links the
 * article to the turn.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const user = await requireRole(STAFF_ROLES, request.headers);
    const fromChat = new URL(request.url).searchParams.get("fromChat");
    if (fromChat !== null) {
      if (!QUESTION_MANAGER_ROLES.includes(user.role)) throw errors.forbidden();
      if (!(await getChatDraftSource(fromChat))) throw errors.notFound();
    }
    const parsed = createArticleInput.parse(await readJson(request));
    const input: CreateArticleInput =
      fromChat === null ? parsed : { ...parsed, th: { ...parsed.th, status: "DRAFT" }, en: parsed.en ? { ...parsed.en, status: "DRAFT" } : null };
    const { article, toIndex } = await createArticle(user.id, input);
    await enqueueIndexJobs(toIndex);
    return ok(article, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
