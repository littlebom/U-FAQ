import { QUESTION_MANAGER_ROLES, requireRole } from "@/features/auth/server";
import { listUnanswered, noStore, unansweredQuery } from "@/features/chat/server";
import { okList } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** Spec 3 §9: the questions the chatbot found nothing for. SUPERVISOR and ADMIN. */
export async function GET(request: Request) {
  try {
    await requireRole(QUESTION_MANAGER_ROLES, request.headers);
    const { data, meta } = await listUnanswered(unansweredQuery.parse(Object.fromEntries(new URL(request.url).searchParams)));
    return noStore(okList(data, meta));
  } catch (error) {
    return noStore(handleApiError(error));
  }
}
