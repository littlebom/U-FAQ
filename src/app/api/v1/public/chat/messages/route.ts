import { requestClientIp } from "@/features/auth/client-ip";
import { getCurrentUser } from "@/features/auth/server";
import { CHAT_TOKEN_HEADER, ChatLimitError, messageInput, noStore, openChat, sendMessage } from "@/features/chat/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { fail, ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

function limited(error: ChatLimitError): Response {
  const response = error.unavailable
    ? fail("LIMIT_UNAVAILABLE", "chatbot ใช้ไม่ได้ชั่วคราว กรุณาลองใหม่ภายหลัง", 503)
    : fail("RATE_LIMITED", "คุณส่งข้อความบ่อยเกินไป กรุณาลองใหม่ภายหลัง", 429);
  response.headers.set("Retry-After", String(error.retryAfterSec));
  return response;
}

/**
 * Spec 3 §5: one message to the chatbot, answered in this request. The order is plan 3A decision 7: origin, chatbot
 * on, body; then, inside sendMessage, the conversation, the per-person limit and the daily budget. A failure while
 * answering is a 201 with an ERROR turn: the question was taken and may be sent again.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const settings = await openChat();
    const input = messageInput.parse(await readJson(request));
    const user = await getCurrentUser(request.headers);
    const caller = { userId: user?.id ?? null, token: request.headers.get(CHAT_TOKEN_HEADER), ip: requestClientIp(request.headers) };
    return noStore(ok(await sendMessage(input, caller, settings), { status: 201 }));
  } catch (error) {
    if (error instanceof ChatLimitError) return noStore(limited(error));
    return noStore(handleApiError(error));
  }
}
