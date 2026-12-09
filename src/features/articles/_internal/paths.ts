import type { Locale } from "@/shared/lib/i18n/config";

/**
 * Next 16 passes dynamic route params percent-encoded (a Thai slug arrives as `%E0%B8…`). Slugs never contain `%`,
 * so decoding an already-decoded slug changes nothing, and input that cannot be decoded is returned as it is.
 */
export function decodeSlug(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function articlePath(locale: Locale, slug: string): string {
  return `/${locale}/a/${encodeURIComponent(slug)}`;
}

export function categoryPath(locale: Locale, slug: string): string {
  return `/${locale}/c/${encodeURIComponent(slug)}`;
}
