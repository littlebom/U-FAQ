import type { Locale } from "./config";
import { UI_MESSAGES } from "./messages";

export type TParams = Record<string, string | number>;

/** Whether a message key exists in the dictionary (for dynamic-key fallbacks). */
export function hasMessage(key: string): boolean {
  return key in UI_MESSAGES;
}

/** keys already warned about — one console line per missing key per page load */
const warnedMissing = new Set<string>();

/**
 * Dev-only safety net : a lookup of a key that is not in the dictionary logs
 * one warning per key. Off in production (no behaviour change) and under vitest (`NODE_ENV=test`),
 * where many tests look up unknown keys on purpose. Client-safe: Next inlines `NODE_ENV`.
 */
function warnMissing(key: string): void {
  const env = process.env.NODE_ENV;
  if (env === "production" || env === "test" || warnedMissing.has(key)) return;
  warnedMissing.add(key);
  console.warn(`[i18n] missing message key "${key}" — add it to src/shared/lib/i18n/messages/ or check the caller`);
}

/**
 * Resolve a UI message key for a locale. Falls back to Thai (the source
 * language), then to the key itself — so a missing translation degrades
 * visibly but never crashes. Supports `{name}` placeholder interpolation.
 */
export function translate(locale: Locale, key: string, params?: TParams): string {
  const entry = UI_MESSAGES[key];
  if (!entry) warnMissing(key);
  let out = entry ? (entry[locale] ?? entry.th ?? key) : key;
  if (params) {
    for (const [name, value] of Object.entries(params)) {
      // A function, not a string: a value is put in as it is, also one holding `$&`, `$$`, `$'` or `$`` (what a visitor typed).
      out = out.replaceAll(`{${name}}`, () => String(value));
    }
  }
  return out;
}

export type TFunction = (key: string, params?: TParams) => string;

/** A bound translator: `const t = makeT(locale); t("site.name")`. */
export function makeT(locale: Locale): TFunction {
  return (key: string, params?: TParams) => translate(locale, key, params);
}

/**
 * A translator that answers `overrides[key]` for a key that has one: the site name an ADMIN set in /admin/settings
 * replaces the built-in `site.name`. An override is shown as it is, with no placeholder filling.
 */
export function withOverrides(t: TFunction, overrides?: Readonly<Record<string, string>>): TFunction {
  if (!overrides || Object.keys(overrides).length === 0) return t;
  return (key, params) => (Object.hasOwn(overrides, key) ? overrides[key] : t(key, params));
}
