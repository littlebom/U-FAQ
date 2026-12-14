import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { approveAnswer, approveInput } from "@/features/questions/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { okEmpty } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

type Ctx = { params: Promise<{ id: string }> };

/** Spec 2 §5: a supervisor sends an answer in review to the asker, corrected or as it stands. */
export async function POST(request: Request, { params }: Ctx) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const user = await requireRole(STAFF_ROLES, request.headers);
    const { id } = await params;
    const { answerHtml } = approveInput.parse(await readJson(request));
    await approveAnswer(user, id, answerHtml);
    return okEmpty();
  } catch (error) {
    return handleApiError(error);
  }
}
