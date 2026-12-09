import type { Locale } from "@/shared/lib/i18n/config";

/** Where to go after signing in. Only same-site paths are accepted, so the login page cannot be used as an open redirect. */
export function safeCallbackPath(raw: string | undefined | null, locale: Locale): string {
  if (raw && raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/\\")) return raw;
  return `/${locale}/account`;
}

const ERROR_KEYS: Record<string, string> = {
  invalid_token: "auth.error.linkInvalid",
  expired_token: "auth.error.linkInvalid",
  account_disabled: "auth.error.disabled",
  failed_to_create_session: "auth.error.disabled",
  unable_to_create_session: "auth.error.disabled",
  account_not_linked: "auth.error.notLinked",
  email_not_found: "auth.error.noEmail",
  email_unavailable: "auth.error.unavailable",
};

/** The message for a better-auth error code (from `?error=` after a redirect, or from a client call). */
export function loginErrorKey(code: string): string {
  return ERROR_KEYS[code.toLowerCase()] ?? "auth.error.generic";
}
