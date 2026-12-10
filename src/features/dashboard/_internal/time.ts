/** Asia/Bangkok is UTC+7 all year (no daylight saving), so a calendar day there is the UTC clock moved by seven hours. */
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** How many days the AI usage chart covers, today included. */
export const USAGE_DAYS = 30;

/** The calendar day in Bangkok at this instant, as YYYY-MM-DD. */
export function bangkokDay(at: Date): string {
  return new Date(at.getTime() + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
}

/** The instant a Bangkok calendar day (YYYY-MM-DD) starts. */
export function bangkokDayStart(day: string): Date {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) - BANGKOK_OFFSET_MS);
}

/** Whole Bangkok calendar days from `earlier` to `later`: 0 on the same day, 1 for yesterday. */
export function bangkokDaysBetween(earlier: Date, later: Date): number {
  return Math.round((bangkokDayStart(bangkokDay(later)).getTime() - bangkokDayStart(bangkokDay(earlier)).getTime()) / DAY_MS);
}

/**
 * The last `days` Bangkok calendar days, oldest first and ending today, with the instants that bound them:
 * `start` is included, `end` (the start of tomorrow) is not.
 */
export function usageWindow(now: Date, days: number = USAGE_DAYS): { days: string[]; start: Date; end: Date } {
  const todayStart = bangkokDayStart(bangkokDay(now)).getTime();
  const list = Array.from({ length: days }, (_, i) => bangkokDay(new Date(todayStart - (days - 1 - i) * DAY_MS)));
  return { days: list, start: new Date(todayStart - (days - 1) * DAY_MS), end: new Date(todayStart + DAY_MS) };
}
