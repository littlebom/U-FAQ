import { isLocale, LOCALE_COOKIE, type Locale } from "./config";

/** The same page in another language: the first segment is swapped when it is a locale; other paths stay as they are. */
export function switchLocalePath(pathname: string, target: Locale): string {
  const segments = pathname.split("/");
  if (segments.length > 1 && isLocale(segments[1])) {
    segments[1] = target;
    return segments.join("/");
  }
  return pathname;
}

/**
 * The query string for the same page in another language. A `callbackURL` that is a locale path (`/th/account`) moves
 * to the target language too, so a person who switches language on the login page lands in the language they chose.
 */
export function switchLocaleSearch(search: string, target: Locale): string {
  const params = new URLSearchParams(search);
  const callback = params.get("callbackURL");
  if (!callback) return search;
  const switched = switchLocalePath(callback, target);
  if (switched === callback) return search;
  params.set("callbackURL", switched);
  return `?${params.toString()}`;
}

const ONE_YEAR = 60 * 60 * 24 * 365;

/**
 * document.cookie value that remembers the language for `/` and /admin (spec §6). `secure`: the page is on https.
 * The cookie holds no secret; Secure keeps a network attacker on plain http from planting a value for the https site.
 */
export function localeCookie(locale: Locale, secure = false): string {
  return `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=${ONE_YEAR}; SameSite=Lax${secure ? "; Secure" : ""}`;
}

/** The same cookie as options for a route handler's `cookies.set`. Secure exactly when the app's own address is https. */
export function localeCookieOptions(appUrl: string): { path: "/"; maxAge: number; sameSite: "lax"; secure: boolean } {
  return { path: "/", maxAge: ONE_YEAR, sameSite: "lax", secure: appUrl.startsWith("https://") };
}
