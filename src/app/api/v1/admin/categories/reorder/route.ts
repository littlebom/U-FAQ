import { reorderCategories, reorderCategoriesInput } from "@/features/articles/server";
import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** Body `{ ids }`: every category id once, in the new display order. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    await requireRole(STAFF_ROLES, request.headers);
    const { ids } = reorderCategoriesInput.parse(await readJson(request));
    return ok(await reorderCategories(ids));
  } catch (error) {
    return handleApiError(error);
  }
}
