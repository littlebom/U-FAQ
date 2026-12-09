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

/** document.cookie value that remembers the language for `/` and /admin (spec §6). */
export function localeCookie(locale: Locale): string {
  return `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax`;
}
