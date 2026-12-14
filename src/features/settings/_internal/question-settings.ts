import { z } from "zod";

/** Who may send a question (spec 2 §3): anyone, signed-in people only, or no one. */
export const QUESTION_MODES = ["OPEN", "LOGIN", "CLOSED"] as const;
export type QuestionMode = (typeof QUESTION_MODES)[number];

export interface QuestionSettings {
  questionMode: QuestionMode;
  /** true: an answer written by STAFF waits for a supervisor before it is sent */
  answerReview: boolean;
}

/** The `key` values of the `settings` table that belong to the question system. */
export const QUESTION_SETTING_KEYS = ["questionMode", "answerReview"] as const;
export type QuestionSettingKey = (typeof QUESTION_SETTING_KEYS)[number];

/** Closed until an ADMIN has named supervisors and set up email, then opens it (spec 2 §3). */
export const QUESTION_SETTINGS_DEFAULT: QuestionSettings = { questionMode: "CLOSED", answerReview: false };

/** The whole card, sent with PUT. */
export const questionSettingsInput = z.strictObject({
  questionMode: z.enum(QUESTION_MODES),
  answerReview: z.boolean(),
});

const storedMode = z.enum(QUESTION_MODES);
const storedFlag = z.boolean();

/** The question settings from rows of the `settings` table. A missing row, or a value of the wrong shape, is the default. */
export function questionSettingsFromRows(rows: ReadonlyArray<{ key: string; value: unknown }>): QuestionSettings {
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  const mode = storedMode.safeParse(byKey.get("questionMode"));
  const review = storedFlag.safeParse(byKey.get("answerReview"));
  return {
    questionMode: mode.success ? mode.data : QUESTION_SETTINGS_DEFAULT.questionMode,
    answerReview: review.success ? review.data : QUESTION_SETTINGS_DEFAULT.answerReview,
  };
}
