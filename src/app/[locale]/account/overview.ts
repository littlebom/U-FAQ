import "server-only";
import { listMyConversations, type MyConversation } from "@/features/chat/server";
import { claimQuestions, countMyAnsweredQuestions, listMyQuestions, type MyQuestionRow } from "@/features/questions/server";
import { logger } from "@/shared/lib/infra/logger";

/** How many questions and conversations each card of the account page lists. */
export const RECENT = 3;

/** A part of the page that was read, or could not be: the page then shows that card's error state, not a failed page. */
export type Part<T> = { ok: true; value: T } | { ok: false };

export interface AccountOverview {
  questions: Part<{ asked: number; answered: number; recent: MyQuestionRow[] }>;
  /** null while the chatbot is off: nothing about conversations is read */
  conversations: Part<{ total: number; recent: MyConversation[] }> | null;
}

async function part<T>(component: string, userId: string, read: () => Promise<T>): Promise<Part<T>> {
  try {
    return { ok: true, value: await read() };
  } catch (err) {
    logger.error("account overview part not loaded", { component, userId, err: err instanceof Error ? err.name : typeof err });
    return { ok: false };
  }
}

/**
 * The numbers and lists of /[locale]/account, for the signed-in account only (its id comes from the session, never from
 * the request). The page composes the questions and chat features here, as the admin home composes its cards: neither
 * feature imports the other. Like the My questions page, it first binds the questions asked from the account's own
 * address; a failed bind still shows the rest.
 */
export async function loadAccountOverview(user: { id: string }, opts: { chat: boolean }): Promise<AccountOverview> {
  const questions = part("questions", user.id, async () => {
    try {
      await claimQuestions(user);
    } catch (err) {
      logger.error("questions not claimed", { component: "questions", userId: user.id, err: err instanceof Error ? err.name : typeof err });
    }
    const [{ data, meta }, answered] = await Promise.all([listMyQuestions(user.id, 1), countMyAnsweredQuestions(user.id)]);
    return { asked: meta.total, answered, recent: data.slice(0, RECENT) };
  });
  const conversations = opts.chat
    ? part("chat", user.id, async () => {
        const { items, total } = await listMyConversations(user.id, 1);
        return { total, recent: items.slice(0, RECENT) };
      })
    : null;
  return { questions: await questions, conversations: await conversations };
}
