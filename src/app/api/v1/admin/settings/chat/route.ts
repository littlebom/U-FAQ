import { ADMIN_ROLES, requireRole } from "@/features/auth/server";
import { chatSettingsInput, readChatSettings, saveChatSettings } from "@/features/settings/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { logger } from "@/shared/lib/infra/logger";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** The chat settings, for the card in /admin/settings (spec 3 §3). */
export async function GET(request: Request) {
  try {
    await requireRole(ADMIN_ROLES, request.headers);
    return ok(await readChatSettings());
  } catch (error) {
    return handleApiError(error);
  }
}

/** Save the card: whether the chatbot answers, and its questions per day. */
export async function PUT(request: Request) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const admin = await requireRole(ADMIN_ROLES, request.headers);
    const input = chatSettingsInput.parse(await readJson(request));
    const saved = await saveChatSettings(input);
    logger.info("chat settings saved", { component: "settings", actorId: admin.id, chatEnabled: saved.chatEnabled, chatDailyLimit: saved.chatDailyLimit });
    return ok(saved);
  } catch (error) {
    return handleApiError(error);
  }
}
