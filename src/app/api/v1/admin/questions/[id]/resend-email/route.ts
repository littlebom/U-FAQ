import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { resendAnswerEmail } from "@/features/questions/server";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { okEmpty } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

type Ctx = { params: Promise<{ id: string }> };

/** Spec 2 §10: a supervisor queues again the asker's email that failed. No body. */
export async function POST(request: Request, { params }: Ctx) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const user = await requireRole(STAFF_ROLES, request.headers);
    const { id } = await params;
    await resendAnswerEmail(user, id);
    return okEmpty();
  } catch (error) {
    return handleApiError(error);
  }
}
