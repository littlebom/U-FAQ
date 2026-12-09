import "server-only";
import { cookies } from "next/headers";
import { asLocale, LOCALE_COOKIE, type Locale } from "./config";

/** The language of pages without a locale in the URL (/admin): the NEXT_LOCALE cookie, else Thai (spec §6). */
export async function getCookieLocale(): Promise<Locale> {
  return asLocale((await cookies()).get(LOCALE_COOKIE)?.value);
}
