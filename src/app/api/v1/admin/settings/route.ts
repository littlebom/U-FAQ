import { ADMIN_ROLES, requireRole } from "@/features/auth/server";
import { readSettings, saveSettings, settingsInput } from "@/features/settings/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { logger } from "@/shared/lib/infra/logger";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** The saved settings, for the form in /admin/settings (spec §9). */
export async function GET(request: Request) {
  try {
    await requireRole(ADMIN_ROLES, request.headers);
    return ok(await readSettings());
  } catch (error) {
    return handleApiError(error);
  }
}

/** Save the whole form: site name, contact email and privacy policy. The policy HTML is sanitized before it is stored. */
export async function PUT(request: Request) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const admin = await requireRole(ADMIN_ROLES, request.headers);
    const input = settingsInput.parse(await readJson(request));
    const saved = await saveSettings(input);
    logger.info("settings saved", { component: "settings", actorId: admin.id });
    return ok(saved);
  } catch (error) {
    return handleApiError(error);
  }
}
