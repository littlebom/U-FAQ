import type { Locale } from "@/shared/lib/i18n/config";

/** Where to go after signing in. Only same-site paths are accepted, so the login page cannot be used as an open redirect. */
export function safeCallbackPath(raw: string | undefined | null, locale: Locale): string {
  const fallback = `/${locale}/account`;
  if (!raw || !raw.startsWith("/") || /[\\\t\r\n]/.test(raw)) return fallback;
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return fallback;
  }
  if (decoded.startsWith("//") || decoded.startsWith("/\\") || /[\\\t\r\n]/.test(decoded)) return fallback;
  return raw;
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

/** The query string without `error`: once the person retries, a reload must not bring the old message back. */
export function withoutErrorParam(search: string): string {
  const params = new URLSearchParams(search);
  if (!params.has("error")) return search;
  params.delete("error");
  const rest = params.toString();
  return rest ? `?${rest}` : "";
}

/** The sign-in card's tabs, in order: the password first, the email link second. */
export const LOGIN_TABS = ["password", "emailLink"] as const;
export type LoginTab = (typeof LOGIN_TABS)[number];

/** The tab a key moves to from `current` (ArrowLeft/ArrowRight wrap, Home/End jump), or null for any other key. */
export function tabForKey(current: LoginTab, key: string): LoginTab | null {
  const at = LOGIN_TABS.indexOf(current);
  const last = LOGIN_TABS.length - 1;
  if (key === "ArrowRight") return LOGIN_TABS[at === last ? 0 : at + 1];
  if (key === "ArrowLeft") return LOGIN_TABS[at === 0 ? last : at - 1];
  if (key === "Home") return LOGIN_TABS[0];
  if (key === "End") return LOGIN_TABS[last];
  return null;
}

/** The `?error=` codes of a failed or expired email link: the card then opens on the email-link tab, to ask for a new one. */
const LINK_ERRORS = new Set(["invalid_token", "expired_token"]);

/** The tab the sign-in card opens on: the email link after a failed link, the password otherwise. */
export function initialLoginTab(error: string | null): LoginTab {
  return error && LINK_ERRORS.has(error.toLowerCase()) ? "emailLink" : "password";
}
