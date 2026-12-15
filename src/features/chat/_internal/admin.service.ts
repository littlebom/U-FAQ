import "server-only";
import { z } from "zod";
import { getChatSettings } from "@/features/settings/server";
import type { Prisma } from "@/generated/prisma";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { buildPaginationMeta, type PaginationMeta } from "@/shared/types";
import { ADMIN_CHAT_PAGE_SIZE, dayRange, type ChatFlag } from "./admin-query";
import { turnsToday } from "./limits";
import { toTurnViews, TURN_SELECT } from "./turn-view";
import type { ChatOverview, StaffConversationRow, StaffConversationView, UnansweredRow } from "./types";

/**
 * Everything staff read about the chatbot (spec 3 §9). Nothing here selects `userId` or `tokenHash`: staff never learn
 * whose conversation it is (spec 3 §2).
 */

const FLAG_WHERE: Record<ChatFlag, Prisma.ChatTurnWhereInput> = {
  down: { feedback: "DOWN" },
  noAnswer: { outcome: "NO_ANSWER" },
  error: { outcome: "ERROR" },
};

/** The questions the chatbot found nothing for, newest first: what an article is missing for. */
export async function listUnanswered(query: { from?: string; to?: string; page: number }): Promise<{ data: UnansweredRow[]; meta: PaginationMeta }> {
  const range = dayRange(query.from, query.to);
  const where: Prisma.ChatTurnWhereInput = { outcome: "NO_ANSWER", ...(range.gte || range.lt ? { createdAt: range } : {}) };
  const [total, rows] = await Promise.all([
    prisma.chatTurn.count({ where }),
    prisma.chatTurn.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (query.page - 1) * ADMIN_CHAT_PAGE_SIZE,
      take: ADMIN_CHAT_PAGE_SIZE,
      select: { id: true, conversationId: true, question: true, standaloneQuery: true, createdAt: true, conversation: { select: { locale: true } } },
    }),
  ]);
  return {
    data: rows.map((row) => ({ turnId: row.id, conversationId: row.conversationId, query: row.standaloneQuery ?? row.question, locale: row.conversation.locale, createdAt: row.createdAt.toISOString() })),
    meta: buildPaginationMeta(query.page, ADMIN_CHAT_PAGE_SIZE, total),
  };
}

/** Every conversation, the one with the newest message first, optionally only those carrying a flag. */
export async function listConversations(query: { flag?: ChatFlag; page: number }): Promise<{ data: StaffConversationRow[]; meta: PaginationMeta }> {
  const where: Prisma.ChatConversationWhereInput = query.flag ? { turns: { some: FLAG_WHERE[query.flag] } } : {};
  const [total, rows] = await Promise.all([
    prisma.chatConversation.count({ where }),
    prisma.chatConversation.findMany({
      where,
      orderBy: [{ lastMessageAt: "desc" }, { id: "asc" }],
      skip: (query.page - 1) * ADMIN_CHAT_PAGE_SIZE,
      take: ADMIN_CHAT_PAGE_SIZE,
      select: { id: true, locale: true, lastMessageAt: true, turns: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { question: true, outcome: true, feedback: true } } },
    }),
  ]);
  return {
    data: rows.map((row) => ({
      id: row.id,
      title: row.turns[0]?.question ?? "",
      turns: row.turns.length,
      locale: row.locale,
      lastMessageAt: row.lastMessageAt.toISOString(),
      flags: {
        down: row.turns.some((turn) => turn.feedback === "DOWN"),
        noAnswer: row.turns.some((turn) => turn.outcome === "NO_ANSWER"),
        error: row.turns.some((turn) => turn.outcome === "ERROR"),
      },
    })),
    meta: buildPaginationMeta(query.page, ADMIN_CHAT_PAGE_SIZE, total),
  };
}

/** TURN_SELECT plus what was searched: for staff only, never for the public or account routes. */
const STAFF_TURN_SELECT = { ...TURN_SELECT, standaloneQuery: true } satisfies Prisma.ChatTurnSelect;

/** One conversation as staff read it: every turn with what was searched; null when it does not exist. */
export async function getConversationForStaff(id: string): Promise<StaffConversationView | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const found = await prisma.chatConversation.findUnique({
    where: { id },
    select: { id: true, locale: true, createdAt: true, lastMessageAt: true, turns: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: STAFF_TURN_SELECT } },
  });
  if (!found) return null;
  const views = await toTurnViews(found.turns, found.locale);
  return {
    id: found.id,
    locale: found.locale,
    createdAt: found.createdAt.toISOString(),
    lastMessageAt: found.lastMessageAt.toISOString(),
    turns: views.map((view, index) => ({ ...view, standaloneQuery: found.turns[index].standaloneQuery })),
  };
}

/** The longest title the article form takes (the articles feature's limit, not exported through a public face). */
const ARTICLE_TITLE_MAX = 500;

/**
 * What /admin/articles/new?fromChat= starts from (plan 3C decision 5): the question the chatbot found nothing for, on
 * one line. It is text a visitor or the model wrote: a draft title for a person to rewrite, nothing more. null for a
 * turn that does not exist or was answered.
 */
export async function getChatDraftSource(turnId: string): Promise<{ turnId: string; title: string } | null> {
  if (!z.uuid().safeParse(turnId).success) return null;
  const turn = await prisma.chatTurn.findUnique({ where: { id: turnId }, select: { id: true, outcome: true, question: true, standaloneQuery: true } });
  if (!turn || turn.outcome !== "NO_ANSWER") return null;
  const title = Array.from((turn.standaloneQuery ?? turn.question).replace(/\s+/g, " ").trim()).slice(0, ARTICLE_TITLE_MAX).join("");
  return { turnId: turn.id, title };
}

/**
 * The numbers of the admin home's Chatbot card (spec 3 §9): questions today against the budget, and the last 7 days by
 * outcome. Counted from the rows that still exist. Never throws: null when the numbers cannot be read.
 */
export async function getChatOverview(): Promise<ChatOverview | null> {
  try {
    const settings = await getChatSettings();
    const [today, rows] = await Promise.all([
      turnsToday(),
      prisma.$queryRaw<Array<{ total: number; answered: number; no_answer: number }>>`
        SELECT count(*)::int AS total,
               count(*) FILTER (WHERE outcome = 'ANSWERED')::int AS answered,
               count(*) FILTER (WHERE outcome = 'NO_ANSWER')::int AS no_answer
        FROM chat_turns
        WHERE created_at >= now() - interval '7 days'`,
    ]);
    const week = rows[0] ?? { total: 0, answered: 0, no_answer: 0 };
    return { enabled: settings.chatEnabled, today, dailyLimit: settings.chatDailyLimit, week: { total: week.total, answered: week.answered, noAnswer: week.no_answer } };
  } catch (err) {
    logger.error("chat overview not loaded", { component: "chat", err: err instanceof Error ? err.name : typeof err });
    return null;
  }
}
