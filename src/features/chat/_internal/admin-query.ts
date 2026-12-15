import { z } from "zod";

/** Rows on a page of the two staff lists (spec 3 §9). */
export const ADMIN_CHAT_PAGE_SIZE = 50;

/** The marks a conversation can carry in the staff list. */
export const CHAT_FLAGS = ["down", "noAnswer", "error"] as const;
export type ChatFlag = (typeof CHAT_FLAGS)[number];

const page = z.coerce.number().int().min(1).max(10_000).catch(1);
/** A calendar day `YYYY-MM-DD` that exists; anything else is ignored (a hand-typed URL never breaks the page). */
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00+07:00`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value))
  .optional()
  .catch(undefined);

const drop = <T extends Record<string, unknown>>(value: T) => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;

/** `?from=&to=&page=` of the unanswered report. */
export const unansweredQuery = z.object({ from: day, to: day, page }).transform(drop);
/** `?flag=&page=` of the conversation list. */
export const conversationsQuery = z.object({ flag: z.enum(CHAT_FLAGS).optional().catch(undefined), page }).transform(drop);

const DAY_MS = 24 * 60 * 60_000;

/** Two days in Asia/Bangkok (UTC+7, no daylight saving) as instants: from the start of `from` to the end of `to`. */
export function dayRange(from?: string, to?: string): { gte?: Date; lt?: Date } {
  return {
    ...(from ? { gte: new Date(`${from}T00:00:00+07:00`) } : {}),
    ...(to ? { lt: new Date(new Date(`${to}T00:00:00+07:00`).getTime() + DAY_MS) } : {}),
  };
}
