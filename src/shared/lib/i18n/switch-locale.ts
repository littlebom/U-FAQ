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

/** document.cookie value that remembers the language for `/` and /admin (spec §6). */
export function localeCookie(locale: Locale): string {
  return `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax`;
}
