import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { getTranslationDraftStatus, requestTranslationDraft, translationDraftInput } from "@/features/translation/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

type Ctx = { params: Promise<{ id: string }> };

/** Where the article's translation draft stands: idle, running, done or failed (plan 1E decision 8). The form polls this. */
export async function GET(request: Request, { params }: Ctx) {
  try {
    await requireRole(STAFF_ROLES, request.headers);
    const { id } = await params;
    return ok(await getTranslationDraftStatus(id));
  } catch (error) {
    return handleApiError(error);
  }
}

/** Spec §6 "ร่างคำแปลด้วย AI": queue the translate-draft job of this article. Body: `{ overwrite?: boolean }`. */
export async function POST(request: Request, { params }: Ctx) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    await requireRole(STAFF_ROLES, request.headers);
    const { id } = await params;
    const input = translationDraftInput.parse(await readJson(request));
    return ok(await requestTranslationDraft(id, input), { status: 202 });
  } catch (error) {
    return handleApiError(error);
  }
}
