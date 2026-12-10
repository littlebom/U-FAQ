import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { bangkokDaysBetween } from "./time";

/** Thai dates use the Buddhist calendar (2569); English dates use the Gregorian one (2026). */
const TAG: Record<Locale, string> = { th: "th-TH-u-ca-buddhist", en: "en-GB" };
const ZONE = "Asia/Bangkok";

/** "วันพฤหัสบดีที่ 10 ธันวาคม 2569" / "Thursday, 10 December 2026": the day in Bangkok at this instant. */
export function longDate(locale: Locale, at: Date): string {
  return new Intl.DateTimeFormat(TAG[locale], { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: ZONE }).format(at);
}

/** A calendar day (YYYY-MM-DD) as "11 พ.ย." / "11 Nov", or with the year when `withYear`. */
export function shortDay(locale: Locale, day: string, withYear = false): string {
  return new Intl.DateTimeFormat(TAG[locale], { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" }).format(
    new Date(`${day}T00:00:00.000Z`),
  );
}

/** "11 พ.ย. – 10 ธ.ค. 2569" */
export function dayRange(locale: Locale, first: string, last: string): string {
  return `${shortDay(locale, first)} – ${shortDay(locale, last, true)}`;
}

/** 12486 as "12,486". */
export function wholeNumber(locale: Locale, value: number): string {
  return new Intl.NumberFormat(TAG[locale], { maximumFractionDigits: 0 }).format(value);
}

/** A large count in a short form: from one million up "2.36 ล้าน" / "2.36M"; below that the whole number. */
export function compactNumber(locale: Locale, value: number): string {
  if (value < 1_000_000) return wholeNumber(locale, value);
  const millions = new Intl.NumberFormat(TAG[locale], { maximumFractionDigits: 2 }).format(value / 1_000_000);
  return translate(locale, "dash.number.million", { n: millions });
}

/** Articles per category with at most one decimal ("8", "7.3"); null when there is no category to divide by. */
export function averagePerCategory(locale: Locale, articles: number, categories: number): string | null {
  if (categories <= 0) return null;
  return new Intl.NumberFormat(TAG[locale], { maximumFractionDigits: 1 }).format(articles / categories);
}

/**
 * How long ago, read in Bangkok: "เมื่อสักครู่", "เมื่อ 12 นาทีที่แล้ว", "เมื่อ 5 ชั่วโมงที่แล้ว" (the same day),
 * "เมื่อวานนี้ 16:42", "เมื่อ 3 วันที่แล้ว" (up to 6), then the date "3 ธ.ค. 2569". A time in the future reads as "just now".
 */
export function relativeTime(locale: Locale, iso: string, now: Date): string {
  const then = new Date(iso);
  const elapsed = now.getTime() - then.getTime();
  if (elapsed < 60_000) return translate(locale, "dash.time.now");
  if (elapsed < 3_600_000) return translate(locale, "dash.time.minutes", { n: Math.floor(elapsed / 60_000) });
  const days = bangkokDaysBetween(then, now);
  if (days <= 0) return translate(locale, "dash.time.hours", { n: Math.floor(elapsed / 3_600_000) });
  if (days === 1) {
    const time = new Intl.DateTimeFormat(TAG[locale], { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: ZONE }).format(then);
    return translate(locale, "dash.time.yesterday", { time });
  }
  if (days < 7) return translate(locale, "dash.time.days", { n: days });
  return new Intl.DateTimeFormat(TAG[locale], { day: "numeric", month: "short", year: "numeric", timeZone: ZONE }).format(then);
}
