import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** The signed-in staff member. The smallest admin API: it proves requireRole guards /api/v1/admin. */
export async function GET(request: Request) {
  try {
    return ok(await requireRole(STAFF_ROLES, request.headers));
  } catch (error) {
    return handleApiError(error);
  }
}
