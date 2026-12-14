import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { saveDraft, draftInput } from "@/features/questions/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

type Ctx = { params: Promise<{ id: string }> };

/** Spec 2 §5: the assignee keeps a draft of the answer. Answers `{ answerHtml }`, the answer as stored. */
export async function PUT(request: Request, { params }: Ctx) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const user = await requireRole(STAFF_ROLES, request.headers);
    const { id } = await params;
    const { answerHtml } = draftInput.parse(await readJson(request));
    // The stored (sanitized) answer: the desk's editor knows it as its own (plan 2D decision 11).
    return ok(await saveDraft(user, id, answerHtml));
  } catch (error) {
    return handleApiError(error);
  }
}
