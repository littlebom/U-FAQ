import "server-only";
import { z } from "zod";
import { getChatSettings } from "@/features/settings/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { TURNS_PER_CONVERSATION } from "./constants";
import type { Caller } from "./answer.service";
import { turnsToday } from "./limits";
import { ownsConversation } from "./ownership";
import { toTurnViews, TURN_SELECT } from "./turn-view";
import type { ConversationView } from "./types";

/**
 * What a screen needs before it offers the chatbot: on or off, and whether today's budget still has room. Never a
 * number (spec 3 §7). Never throws: a count that cannot be read is "not available".
 */
export async function getChatStatus(): Promise<{ enabled: boolean; available: boolean }> {
  const settings = await getChatSettings();
  if (!settings.chatEnabled) return { enabled: false, available: false };
  try {
    return { enabled: true, available: (await turnsToday()) < settings.chatDailyLimit };
  } catch {
    return { enabled: true, available: false };
  }
}

/**
 * The caller's own conversation, oldest turn first; null when it does not exist, is not theirs (spec 3 §6) or the id is
 * not a uuid (the database would refuse it).
 */
export async function getConversation(id: string, caller: Pick<Caller, "userId" | "token">): Promise<ConversationView | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const found = await prisma.chatConversation.findUnique({
    where: { id },
    select: { id: true, locale: true, userId: true, tokenHash: true, turns: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: TURN_SELECT } },
  });
  if (!found || !ownsConversation(found, caller)) return null;
  return {
    id: found.id,
    locale: found.locale,
    turns: await toTurnViews(found.turns, found.locale),
    full: found.turns.filter((turn) => turn.outcome !== "ERROR").length >= TURNS_PER_CONVERSATION,
  };
}
