import { cleanQuery } from "@/features/articles/server";
import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { deskListQuery, listDeskQuestions } from "@/features/questions/server";
import { okList } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** Spec 2 §8: a page of one desk tab (`?tab=&q=&page=&unverified=1`). A tab this role does not have falls back to its first. */
export async function GET(request: Request) {
  try {
    const user = await requireRole(STAFF_ROLES, request.headers);
    const query = deskListQuery.parse(cleanQuery(new URL(request.url).searchParams));
    const result = await listDeskQuestions(user, query);
    // okList's meta is PaginationMeta, which names the page size `perPage`
    const { pageSize, ...meta } = result.meta;
    return okList(result.data, { ...meta, perPage: pageSize, tab: result.tab });
  } catch (error) {
    return handleApiError(error);
  }
}
