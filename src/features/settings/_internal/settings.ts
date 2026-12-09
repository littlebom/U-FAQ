import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";

/** The system settings of spec §4. All three are shown to the public; nothing secret is stored here. */
export interface SiteSettings {
  /** "" for a language: that language uses the built-in name (the `site.name` message) */
  siteName: Record<Locale, string>;
  /** null: no contact address is shown */
  contactEmail: string | null;
  /** sanitized HTML; "" for a language: no policy in that language */
  privacyPolicy: Record<Locale, string>;
}

/** The `key` values of the `settings` table this app reads and writes. */
export const SETTING_KEYS = ["siteName", "contactEmail", "privacyPolicy"] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

/** The site name to show in one language. */
export function siteNameOf(settings: SiteSettings, locale: Locale): string {
  return settings.siteName[locale].trim() || translate(locale, "site.name");
}

/**
 * The policy text for a page in `locale`, as stored. English falls back to Thai (`contentLocale` then says "th", and
 * the page shows a notice), as articles do (spec §6). Null: no policy is published.
 */
export function policyFor(settings: SiteSettings, locale: Locale): { html: string; contentLocale: Locale } | null {
  if (settings.privacyPolicy[locale]) return { html: settings.privacyPolicy[locale], contentLocale: locale };
  if (settings.privacyPolicy.th) return { html: settings.privacyPolicy.th, contentLocale: "th" };
  return null;
}
