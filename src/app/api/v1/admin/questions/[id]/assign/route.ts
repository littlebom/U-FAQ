import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { assignQuestion, assignInput } from "@/features/questions/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { okEmpty } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

type Ctx = { params: Promise<{ id: string }> };

/** Spec 2 §5: a supervisor hands the question to an active member of staff (or takes it themself). */
export async function POST(request: Request, { params }: Ctx) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const user = await requireRole(STAFF_ROLES, request.headers);
    const { id } = await params;
    const { assigneeId } = assignInput.parse(await readJson(request));
    await assignQuestion(user, id, assigneeId);
    return okEmpty();
  } catch (error) {
    return handleApiError(error);
  }
}
