import { getCurrentUser } from "@/features/auth/server";
import { CHAT_TOKEN_HEADER, getConversation, noStore, openChat } from "@/features/chat/server";
import { ok } from "@/shared/lib/utils/api-response";
import { errors, handleApiError } from "@/shared/lib/utils/errors";

type Context = { params: Promise<{ id: string }> };

/**
 * Spec 3 §6: the caller's own conversation, for a screen that opens again. An account's conversation by its session,
 * a conversation of nobody by the token in the header. Someone else's, a missing one and a malformed id are the same 404.
 */
export async function GET(request: Request, { params }: Context) {
  try {
    await openChat();
    const { id } = await params;
    const user = await getCurrentUser(request.headers);
    const view = await getConversation(id, { userId: user?.id ?? null, token: request.headers.get(CHAT_TOKEN_HEADER) });
    if (!view) throw errors.notFound();
    return noStore(ok(view));
  } catch (error) {
    return noStore(handleApiError(error));
  }
}
