import { z } from "zod";

/** Spec 3 §3: whether the chatbot answers at all, and how many questions the whole site may ask it in one Bangkok day. */
export interface ChatSettings {
  chatEnabled: boolean;
  chatDailyLimit: number;
}

/** The `key` values of the `settings` table that belong to the chatbot. */
export const CHAT_SETTING_KEYS = ["chatEnabled", "chatDailyLimit"] as const;
export type ChatSettingKey = (typeof CHAT_SETTING_KEYS)[number];

export const CHAT_DAILY_LIMIT_MAX = 100_000;

/** Off until an ADMIN has put the chatbot into the privacy policy and switches it on (spec 3 §12). */
export const CHAT_SETTINGS_DEFAULT: ChatSettings = { chatEnabled: false, chatDailyLimit: 2000 };

const dailyLimit = z.number().int().min(1).max(CHAT_DAILY_LIMIT_MAX);

/** The whole card, sent with PUT. */
export const chatSettingsInput = z.strictObject({ chatEnabled: z.boolean(), chatDailyLimit: dailyLimit });

/** The chat settings from rows of the `settings` table. A missing row, or a value of the wrong shape, is the default. */
export function chatSettingsFromRows(rows: ReadonlyArray<{ key: string; value: unknown }>): ChatSettings {
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  const enabled = z.boolean().safeParse(byKey.get("chatEnabled"));
  const limit = dailyLimit.safeParse(byKey.get("chatDailyLimit"));
  return {
    chatEnabled: enabled.success ? enabled.data : CHAT_SETTINGS_DEFAULT.chatEnabled,
    chatDailyLimit: limit.success ? limit.data : CHAT_SETTINGS_DEFAULT.chatDailyLimit,
  };
}
