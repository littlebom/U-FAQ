import { requireRole } from "@/features/auth/server";
import { listMyConversations, noStore, pageInput } from "@/features/chat/server";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** Spec 3 §8: the signed-in account's own conversations with the chatbot. Works while the chatbot is off (plan 3A decision 14). */
export async function GET(request: Request) {
  try {
    const user = await requireRole([], request.headers);
    const page = pageInput.parse(new URL(request.url).searchParams.get("page"));
    return noStore(ok(await listMyConversations(user.id, page)));
  } catch (error) {
    return noStore(handleApiError(error));
  }
}
