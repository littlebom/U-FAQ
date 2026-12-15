import { getCurrentUser } from "@/features/auth/server";
import { CHAT_TOKEN_HEADER, feedbackInput, noStore, openChat, setFeedback } from "@/features/chat/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

type Context = { params: Promise<{ id: string }> };

/** Spec 3 §11: 👍 / 👎 under an answer of the caller's own conversation; null takes it back. */
export async function PUT(request: Request, { params }: Context) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    await openChat();
    const { feedback } = feedbackInput.parse(await readJson(request));
    const { id } = await params;
    const user = await getCurrentUser(request.headers);
    return noStore(ok(await setFeedback(id, feedback, { userId: user?.id ?? null, token: request.headers.get(CHAT_TOKEN_HEADER) })));
  } catch (error) {
    return noStore(handleApiError(error));
  }
}
