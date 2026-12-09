import { createCategory, createCategoryInput, listCategories } from "@/features/articles/server";
import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** Every category, hidden ones included, in display order. */
export async function GET(request: Request) {
  try {
    await requireRole(STAFF_ROLES, request.headers);
    return ok(await listCategories());
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    await requireRole(STAFF_ROLES, request.headers);
    const input = createCategoryInput.parse(await readJson(request));
    return ok(await createCategory(input), { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
