import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { submitAnswer, submitInput } from "@/features/questions/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

type Ctx = { params: Promise<{ id: string }> };

/** Spec 2 §5: the assignee sends the answer; with review on, a STAFF member's answer waits for a supervisor. */
export async function POST(request: Request, { params }: Ctx) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const user = await requireRole(STAFF_ROLES, request.headers);
    const { id } = await params;
    const { answerHtml } = submitInput.parse(await readJson(request));
    return ok(await submitAnswer(user, id, answerHtml));
  } catch (error) {
    return handleApiError(error);
  }
}
