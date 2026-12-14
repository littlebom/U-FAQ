import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { getDeskQuestion } from "@/features/questions/server";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

type Ctx = { params: Promise<{ id: string }> };

/** Spec 2 §8: one question at the desk, with what this viewer may do now. 404 when it is not theirs to see. */
export async function GET(request: Request, { params }: Ctx) {
  try {
    const user = await requireRole(STAFF_ROLES, request.headers);
    const { id } = await params;
    return ok(await getDeskQuestion(user, id));
  } catch (error) {
    return handleApiError(error);
  }
}
