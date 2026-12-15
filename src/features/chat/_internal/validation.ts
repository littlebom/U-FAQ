import { z } from "zod";
import { LOCALES } from "@/shared/lib/i18n/config";
import { MESSAGE_MAX_CHARS } from "./constants";

const message = z
  .string()
  .transform((text) => text.trim())
  .pipe(z.string().min(1).refine((text) => Array.from(text).length <= MESSAGE_MAX_CHARS, { message: `at most ${MESSAGE_MAX_CHARS} characters` }));

/** `POST /api/v1/public/chat/messages`. Without `conversationId` the message starts a conversation in `locale`. */
export const messageInput = z.strictObject({ conversationId: z.uuid().optional(), locale: z.enum(LOCALES), message });
export type MessageInput = z.infer<typeof messageInput>;

/** `PUT /api/v1/public/chat/turns/<id>/feedback`. null takes the mark back. */
export const feedbackInput = z.strictObject({ feedback: z.enum(["UP", "DOWN"]).nullable() });

/** The `page` query of a list: missing is 1. */
export const pageInput = z
  .string()
  .regex(/^[1-9]\d{0,5}$/)
  .transform(Number)
  .nullish()
  .transform((page) => page ?? 1);
