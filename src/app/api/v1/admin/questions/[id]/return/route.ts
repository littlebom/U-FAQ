import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { returnAnswer, returnInput } from "@/features/questions/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { okEmpty } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

type Ctx = { params: Promise<{ id: string }> };

/** Spec 2 §5: a supervisor sends an answer in review back to its writer with a note. */
export async function POST(request: Request, { params }: Ctx) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const user = await requireRole(STAFF_ROLES, request.headers);
    const { id } = await params;
    const { note } = returnInput.parse(await readJson(request));
    await returnAnswer(user, id, note);
    return okEmpty();
  } catch (error) {
    return handleApiError(error);
  }
}
