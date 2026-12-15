import "server-only";
import { cache } from "react";
import type { Prisma } from "@/generated/prisma";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { CHAT_SETTING_KEYS, CHAT_SETTINGS_DEFAULT, chatSettingsFromRows, type ChatSettingKey, type ChatSettings } from "./chat-settings";

/** The saved chat settings. Throws when the database cannot be read: the settings card must never show defaults instead. */
export async function readChatSettings(): Promise<ChatSettings> {
  const rows = await prisma.setting.findMany({ where: { key: { in: [...CHAT_SETTING_KEYS] } }, select: { key: true, value: true } });
  return chatSettingsFromRows(rows);
}

/**
 * The chat settings for a page or an API. Never throws: when the read fails the chatbot counts as off and the failure
 * is logged, so a settings problem can switch the chatbot off but never on. React `cache` gives one read per request;
 * outside a server render it simply calls through.
 */
export const getChatSettings: () => Promise<ChatSettings> = cache(async () => {
  try {
    return await readChatSettings();
  } catch (err) {
    logger.error("chat settings could not be read: the chatbot counts as off", { component: "settings", err: err instanceof Error ? err.name : typeof err });
    return CHAT_SETTINGS_DEFAULT;
  }
});

/** Save the whole card. */
export async function saveChatSettings(input: ChatSettings): Promise<ChatSettings> {
  const values: Record<ChatSettingKey, Prisma.InputJsonValue> = { chatEnabled: input.chatEnabled, chatDailyLimit: input.chatDailyLimit };
  await prisma.$transaction(
    CHAT_SETTING_KEYS.map((key) => prisma.setting.upsert({ where: { key }, create: { key, value: values[key] }, update: { value: values[key] } })),
  );
  return { chatEnabled: input.chatEnabled, chatDailyLimit: input.chatDailyLimit };
}
