import { QUESTION_MANAGER_ROLES, requireRole } from "@/features/auth/server";
import { getConversationForStaff, noStore } from "@/features/chat/server";
import { ok } from "@/shared/lib/utils/api-response";
import { errors, handleApiError } from "@/shared/lib/utils/errors";

type Context = { params: Promise<{ id: string }> };

/** Spec 3 §9: one conversation, read-only, without its owner. SUPERVISOR and ADMIN. */
export async function GET(request: Request, { params }: Context) {
  try {
    await requireRole(QUESTION_MANAGER_ROLES, request.headers);
    const view = await getConversationForStaff((await params).id);
    if (!view) throw errors.notFound();
    return noStore(ok(view));
  } catch (error) {
    return noStore(handleApiError(error));
  }
}
