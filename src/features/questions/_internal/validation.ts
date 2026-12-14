import { z } from "zod";
import { LOCALES, type Locale } from "@/shared/lib/i18n/config";
import { BODY_MAX, BODY_MIN, NAME_MAX, TITLE_MAX, TITLE_MIN } from "./constants";

/** Any C0 control or DEL: never in a title or a name. */
const CONTROL = /[\u0000-\u001f\u007f]/;
/** The controls a body may not carry: all but line feed, carriage return and tab (Postgres refuses NUL outright). */
const BODY_CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

const fields = {
  title: z.string().trim().min(TITLE_MIN).max(TITLE_MAX).refine((value) => !CONTROL.test(value)),
  /** plain text: line breaks inside are kept, the ends are trimmed */
  body: z.string().trim().min(BODY_MIN).max(BODY_MAX).refine((value) => !BODY_CONTROL.test(value)),
  categoryId: z.uuid().optional(),
  locale: z.enum(LOCALES),
};

const signedIn = z.object(fields);
const anonymous = z.object({
  ...fields,
  name: z.string().trim().min(1).max(NAME_MAX).refine((value) => !CONTROL.test(value)),
  email: z.string().trim().toLowerCase().pipe(z.email().max(320)),
});

export interface AskInput {
  title: string;
  body: string;
  categoryId?: string;
  locale: Locale;
  /** anonymous senders only: a signed-in sender's name and address come from the account */
  name?: string;
  email?: string;
}

/** The text fields of the ask form (spec 2 §6). Unknown fields, and a signed-in sender's name and email, are dropped. */
export function askInput(isAnonymous: boolean): z.ZodType<AskInput> {
  return isAnonymous ? anonymous : signedIn;
}
