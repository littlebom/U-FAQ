import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { listAssignees } from "@/features/questions/server";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** Spec 2 §5: who a question can be handed to, least busy first. Supervisors and admins only. */
export async function GET(request: Request) {
  try {
    const user = await requireRole(STAFF_ROLES, request.headers);
    return ok({ assignees: await listAssignees(user) });
  } catch (error) {
    return handleApiError(error);
  }
}
