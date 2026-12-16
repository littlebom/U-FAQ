import { QUESTION_MANAGER_ROLES, requireRole } from "@/features/auth/server";
import { conversationsQuery, listConversations, noStore } from "@/features/chat/server";
import { okList } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** Spec 3 §9: every conversation with the chatbot, without its owner, optionally by flag. SUPERVISOR and ADMIN. */
export async function GET(request: Request) {
  try {
    await requireRole(QUESTION_MANAGER_ROLES, request.headers);
    const { data, meta } = await listConversations(conversationsQuery.parse(Object.fromEntries(new URL(request.url).searchParams)));
    return noStore(okList(data, meta));
  } catch (error) {
    return noStore(handleApiError(error));
  }
}
