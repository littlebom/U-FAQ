import { getChatStatus } from "@/features/chat/server";
import { ok } from "@/shared/lib/utils/api-response";

/** Spec 3 §7: whether the chatbot is on and still has room today. Read on every request; no number is given away. */
export const dynamic = "force-dynamic";

export async function GET() {
  return ok(await getChatStatus());
}
