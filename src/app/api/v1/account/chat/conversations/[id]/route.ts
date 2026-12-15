import { requireRole } from "@/features/auth/server";
import { deleteMyConversation, noStore } from "@/features/chat/server";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { okEmpty } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

type Context = { params: Promise<{ id: string }> };

/** Spec 3 §10: the owner deletes a conversation at once. Someone else's, a missing one and a malformed id are the same 404. */
export async function DELETE(request: Request, { params }: Context) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const user = await requireRole([], request.headers);
    const { id } = await params;
    await deleteMyConversation(user.id, id);
    return noStore(okEmpty());
  } catch (error) {
    return noStore(handleApiError(error));
  }
}
