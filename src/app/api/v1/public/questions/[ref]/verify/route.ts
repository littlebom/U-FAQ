import { requestClientIp } from "@/features/auth/client-ip";
import { checkLinkLimit, questionIdOfRef, verifyQuestion } from "@/features/questions/server";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { fail, ok } from "@/shared/lib/utils/api-response";
import { errors, handleApiError } from "@/shared/lib/utils/errors";

type Context = { params: Promise<{ ref: string }> };

/** Spec 2 §6: the button "ยืนยันคำถาม" of the question-link page. Opening the link alone never confirms. */
export async function POST(request: Request, { params }: Context) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const limit = await checkLinkLimit(requestClientIp(request.headers));
    if (!limit.allowed) {
      const response = fail("RATE_LIMITED", "เรียกบ่อยเกินไป กรุณารอสักครู่", 429);
      response.headers.set("Retry-After", String(limit.retryAfterSec));
      return response;
    }
    const id = questionIdOfRef((await params).ref);
    const result = id ? await verifyQuestion(id) : "not_found";
    // A wrong link and a deleted question are told apart by nobody (spec 2 §11).
    if (result === "not_found") throw errors.notFound();
    return ok({ status: result });
  } catch (error) {
    return handleApiError(error);
  }
}
