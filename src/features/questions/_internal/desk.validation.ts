import { z } from "zod";
import { DESK_TABS } from "./visibility";

export const ANSWER_MAX = 100_000;
export const NOTE_MAX = 1000;
export const DESK_PAGE_SIZE = 20;
export const CLOSE_REASONS = ["SPAM", "DUPLICATE", "OUT_OF_SCOPE", "OTHER"] as const;
export type CloseReason = (typeof CLOSE_REASONS)[number];

const answerHtml = z.string().max(ANSWER_MAX);
const note = z.string().trim().min(1).max(NOTE_MAX);
/** `DeskQuestion.updatedAt` of the page the reviewer acted on: a page older than the answer is refused (409). */
const seen = z.string().min(1).max(40);

/** `?tab=&q=&page=&unverified=1` of /admin/questions and of its API. */
export const deskListQuery = z.object({
  tab: z.enum(DESK_TABS).optional(),
  q: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  unverified: z
    .enum(["1", "0"])
    .default("0")
    .transform((value) => value === "1"),
});
export type DeskListQuery = z.infer<typeof deskListQuery>;

export const assignInput = z.object({ assigneeId: z.uuid() });
export const draftInput = z.object({ answerHtml });
export const submitInput = z.object({ answerHtml });
/** A supervisor may correct the answer while approving it (spec 2 §5). */
export const approveInput = z.object({ seen, answerHtml: answerHtml.optional() });
export const returnInput = z.object({ seen, note });
export const closeInput = z.object({ reason: z.enum(CLOSE_REASONS), note: note.optional(), notify: z.boolean() });
export type CloseInput = z.infer<typeof closeInput>;
