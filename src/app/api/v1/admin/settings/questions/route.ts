import { ADMIN_ROLES, requireRole } from "@/features/auth/server";
import { questionSettingsInput, readQuestionSettings, saveQuestionSettings } from "@/features/settings/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { logger } from "@/shared/lib/infra/logger";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** The question settings, for the card in /admin/settings (spec 2 §3). */
export async function GET(request: Request) {
  try {
    await requireRole(ADMIN_ROLES, request.headers);
    return ok(await readQuestionSettings());
  } catch (error) {
    return handleApiError(error);
  }
}

/** Save the card: who may ask, and whether a supervisor reviews answers before they are sent. */
export async function PUT(request: Request) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const admin = await requireRole(ADMIN_ROLES, request.headers);
    const input = questionSettingsInput.parse(await readJson(request));
    const saved = await saveQuestionSettings(input);
    logger.info("question settings saved", { component: "settings", actorId: admin.id, questionMode: saved.questionMode, answerReview: saved.answerReview });
    return ok(saved);
  } catch (error) {
    return handleApiError(error);
  }
}
