import { profileInput, requireRole, updateProfile } from "@/features/auth/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { LOCALE_COOKIE } from "@/shared/lib/i18n/config";
import { localeCookieOptions } from "@/shared/lib/i18n/switch-locale";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** Change your own name and language. A language change also sets the NEXT_LOCALE cookie (used by `/` and /admin). */
export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const user = await requireRole([], request.headers);
    const input = profileInput.parse(await readJson(request));
    const profile = await updateProfile(user.id, input);
    const res = ok(profile);
    if (input.locale) {
      res.cookies.set(LOCALE_COOKIE, input.locale, localeCookieOptions(process.env.APP_URL ?? ""));
    }
    return res;
  } catch (error) {
    return handleApiError(error);
  }
}
