import "server-only";
import { z } from "zod";
import { getChatSettings } from "@/features/settings/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { errors, isRecordNotFound } from "@/shared/lib/utils/errors";
import { MY_CONVERSATIONS_PAGE_SIZE, TURNS_PER_CONVERSATION } from "./constants";
import type { Caller } from "./answer.service";
import { chatErrors } from "./errors";
import { turnsToday } from "./limits";
import { ownsConversation } from "./ownership";
import { toTurnViews, TURN_SELECT } from "./turn-view";
import type { ChatFeedback, ConversationView, MyConversationPage } from "./types";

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

/**
 * Mark an answer of the caller's own conversation as useful or not; null takes the mark back. 404 for a turn that is
 * not theirs or an id that is not a uuid, 409 NOT_ANSWERED for a turn that has no answer to mark. A turn deleted after it
 * was read (the sweep, or its owner deleting the conversation) is 404 too.
 */
export async function setFeedback(turnId: string, feedback: ChatFeedback | null, caller: Pick<Caller, "userId" | "token">): Promise<{ id: string; feedback: ChatFeedback | null }> {
  if (!z.uuid().safeParse(turnId).success) throw errors.notFound();
  const turn = await prisma.chatTurn.findUnique({ where: { id: turnId }, select: { id: true, outcome: true, conversation: { select: { userId: true, tokenHash: true } } } });
  if (!turn || !ownsConversation(turn.conversation, caller)) throw errors.notFound();
  if (turn.outcome !== "ANSWERED") throw chatErrors.notAnswered();
  try {
    return await prisma.chatTurn.update({ where: { id: turnId }, data: { feedback }, select: { id: true, feedback: true } });
  } catch (error) {
    if (isRecordNotFound(error)) throw errors.notFound();
    throw error;
  }
}

/** One page of the account's conversations, the one with the newest message first, each named by its first question. */
export async function listMyConversations(userId: string, page: number): Promise<MyConversationPage> {
  const where = { userId };
  const [total, rows] = await Promise.all([
    prisma.chatConversation.count({ where }),
    prisma.chatConversation.findMany({
      where,
      orderBy: [{ lastMessageAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * MY_CONVERSATIONS_PAGE_SIZE,
      take: MY_CONVERSATIONS_PAGE_SIZE,
      select: {
        id: true,
        locale: true,
        lastMessageAt: true,
        turns: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 1, select: { question: true } },
        _count: { select: { turns: true } },
      },
    }),
  ]);
  return {
    items: rows.map((row) => ({ id: row.id, title: row.turns[0]?.question ?? "", turns: row._count.turns, locale: row.locale, lastMessageAt: row.lastMessageAt.toISOString() })),
    total,
    page,
    pageSize: MY_CONVERSATIONS_PAGE_SIZE,
  };
}

/** Delete one of the account's own conversations at once, with its turns and sources. 404 when it is not theirs or the id is not a uuid. */
export async function deleteMyConversation(userId: string, id: string): Promise<void> {
  if (!z.uuid().safeParse(id).success) throw errors.notFound();
  const { count } = await prisma.chatConversation.deleteMany({ where: { id, userId } });
  if (count === 0) throw errors.notFound();
}
