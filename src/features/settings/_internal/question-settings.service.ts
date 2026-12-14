import "server-only";
import { cache } from "react";
import type { Prisma } from "@/generated/prisma";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import {
  QUESTION_SETTING_KEYS,
  QUESTION_SETTINGS_DEFAULT,
  questionSettingsFromRows,
  type QuestionSettingKey,
  type QuestionSettings,
} from "./question-settings";

/** The saved question settings. Throws when the database cannot be read: the settings card must never show defaults instead. */
export async function readQuestionSettings(): Promise<QuestionSettings> {
  const rows = await prisma.setting.findMany({ where: { key: { in: [...QUESTION_SETTING_KEYS] } }, select: { key: true, value: true } });
  return questionSettingsFromRows(rows);
}

/**
 * The question settings for a page or an API. Never throws: when the read fails, questions count as closed and the
 * failure is logged, so a settings problem can close the question form but never open it (spec 2 §3). React `cache`
 * gives one read per request; outside a server render it simply calls through.
 */
export const getQuestionSettings: () => Promise<QuestionSettings> = cache(async () => {
  try {
    return await readQuestionSettings();
  } catch (err) {
    logger.error("question settings could not be read: questions count as closed", {
      component: "settings",
      err: err instanceof Error ? err.name : typeof err,
    });
    return QUESTION_SETTINGS_DEFAULT;
  }
});

/** Save the whole card. Questions already in the system keep moving whatever is chosen here. */
export async function saveQuestionSettings(input: QuestionSettings): Promise<QuestionSettings> {
  const values: Record<QuestionSettingKey, Prisma.InputJsonValue> = {
    questionMode: input.questionMode,
    answerReview: input.answerReview,
  };
  await prisma.$transaction(
    QUESTION_SETTING_KEYS.map((key) => prisma.setting.upsert({ where: { key }, create: { key, value: values[key] }, update: { value: values[key] } })),
  );
  return { questionMode: input.questionMode, answerReview: input.answerReview };
}
