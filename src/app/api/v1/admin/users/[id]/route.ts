import { ADMIN_ROLES, requireRole, updateUser, updateUserInput } from "@/features/auth/server";
import { releaseQuestionsOf } from "@/features/questions/staff-exit";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

type Ctx = { params: Promise<{ id: string }> };

/** Change a role, or close or reopen an account (spec §5 step 3). 409 LAST_ADMIN when it would leave no active ADMIN. */
export async function PATCH(request: Request, { params }: Ctx) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const admin = await requireRole(ADMIN_ROLES, request.headers);
    const { id } = await params;
    const input = updateUserInput.parse(await readJson(request));
    const user = await updateUser(admin.id, id, input);
    // Someone who left the staff answers nothing now: their questions go back to the desk (spec 2 §5)
    if (!user.isActive || user.role === "USER") await releaseQuestionsOf(user.id);
    return ok(user);
  } catch (error) {
    return handleApiError(error);
  }
}
