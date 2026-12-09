import { deleteCategory, updateCategory, updateCategoryInput } from "@/features/articles/server";
import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok, okEmpty } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Ctx) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    await requireRole(STAFF_ROLES, request.headers);
    const { id } = await params;
    const input = updateCategoryInput.parse(await readJson(request));
    return ok(await updateCategory(id, input));
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request, { params }: Ctx) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    await requireRole(STAFF_ROLES, request.headers);
    const { id } = await params;
    await deleteCategory(id);
    return okEmpty();
  } catch (error) {
    return handleApiError(error);
  }
}
