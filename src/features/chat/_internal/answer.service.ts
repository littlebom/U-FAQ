import "server-only";
import { normalizeQuery, searchKnowledge, type KnowledgeChunk } from "@/features/search/server";
import { getChatSettings, type ChatSettings } from "@/features/settings/server";
import { getAi } from "@/shared/lib/ai/provider";
import type { Locale } from "@/shared/lib/i18n/config";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { withTimeout } from "@/shared/lib/infra/queue/define-queue";
import { errors } from "@/shared/lib/utils/errors";
import { HISTORY_TURNS, MODEL_TIMEOUT_MS, PASSAGE_LIMIT, TURN_TIMEOUT_MS, TURNS_PER_CONVERSATION } from "./constants";
import { chatErrors, ChatLimitError } from "./errors";
import { checkChatLimit, turnsToday } from "./limits";
import { newToken, ownsConversation } from "./ownership";
import { ANSWER_SYSTEM, answerPrompt, cleanStandalone, clip, needsRewrite, REWRITE_SYSTEM, rewritePrompt, type HistoryTurn } from "./prompts";
import { toTurnViews, toUnlinkedTurnViews, TURN_SELECT, type StoredTurn } from "./turn-view";
import type { SendResult, TurnView } from "./types";
import type { MessageInput } from "./validation";
import { judge, type Verdict } from "./verdict";

/** Who sends a request: the signed-in account or null, the conversation token of the request or null, the client IP or null. */
export interface Caller {
  userId: string | null;
  token: string | null;
  ip: string | null;
}

/** The settings of a chatbot that is on. Throws 404 CHAT_DISABLED when it is off or its settings cannot be read. */
export async function openChat(): Promise<ChatSettings> {
  const settings = await getChatSettings();
  if (!settings.chatEnabled) throw chatErrors.disabled();
  return settings;
}

interface Thought {
  verdict: Verdict;
  chunks: KnowledgeChunk[];
}

const NOTHING: Thought = { verdict: { outcome: "NO_ANSWER" }, chunks: [] };

/**
 * Spec 3 §5 steps 2 to 6: the standalone question, the search, the model, the verdict. `seen.standalone` is set as
 * soon as it is known, so a turn that fails later still records what was searched.
 */
async function think(message: string, history: HistoryTurn[], locale: Locale, seen: { standalone: string | null }): Promise<Thought> {
  const ai = getAi();
  const flat = message.replace(/\s+/g, " ").trim();
  if (needsRewrite(message, history.length)) {
    const rewritten = await ai.generateText({ system: REWRITE_SYSTEM, prompt: rewritePrompt(history, message), feature: "CHAT", timeoutMs: MODEL_TIMEOUT_MS });
    seen.standalone = cleanStandalone(rewritten.text, flat);
  } else {
    seen.standalone = flat;
  }
  const query = normalizeQuery(seen.standalone);
  if (!query.ok) return NOTHING;
  const chunks = await searchKnowledge({ query: query.query, locale, limit: PASSAGE_LIMIT });
  if (chunks.length === 0) return NOTHING;
  const reply = await ai.generateText({
    system: ANSWER_SYSTEM,
    prompt: answerPrompt(chunks.map((chunk) => ({ title: chunk.title, text: chunk.chunkText })), seen.standalone),
    feature: "CHAT",
    json: true,
    timeoutMs: MODEL_TIMEOUT_MS,
  });
  return { verdict: judge(reply.text, chunks.length), chunks };
}

/** One row per cited article, in the order of its first passage (spec 3 §5 step 7). */
function sourceRows(verdict: Verdict, chunks: KnowledgeChunk[]) {
  if (verdict.outcome !== "ANSWERED") return [];
  const articles = new Map<string, KnowledgeChunk>();
  for (const n of [...verdict.sources].sort((a, b) => a - b)) {
    const chunk = chunks[n - 1];
    if (!articles.has(chunk.articleId)) articles.set(chunk.articleId, chunk);
  }
  return [...articles.values()].map((chunk, index) => ({ articleId: chunk.articleId, locale: chunk.locale, title: clip(chunk.title, 500), position: index + 1 }));
}

/** The name of an error and its code (a Prisma code such as P2025), never its message: a Prisma message can carry the data it was given. */
function failure(err: unknown): { err: string; code?: string } {
  const name = err instanceof Error ? err.name : typeof err;
  const code = err !== null && typeof err === "object" ? (err as { code?: unknown }).code : undefined;
  return typeof code === "string" ? { err: name, code } : { err: name };
}

/** Prisma P2025: the conversation the save updates was deleted while the question was being answered. */
function isRecordNotFound(err: unknown): boolean {
  return err !== null && typeof err === "object" && (err as { name?: unknown }).name === "PrismaClientKnownRequestError" && (err as { code?: unknown }).code === "P2025";
}

/**
 * Spec 3 §5: answer one message and store it as a turn. `settings` come from `openChat`. Throws 404 for a
 * conversation that is not the caller's, 409 CONVERSATION_FULL, ChatLimitError, 503 CHAT_BUDGET_REACHED; a failure
 * while answering is not thrown but stored as an ERROR turn.
 */
export async function sendMessage(input: MessageInput, caller: Caller, settings: ChatSettings): Promise<SendResult> {
  let conversation: { id: string; locale: Locale } | null = null;
  let history: HistoryTurn[] = [];
  if (input.conversationId) {
    const found = await prisma.chatConversation.findUnique({
      where: { id: input.conversationId },
      select: {
        id: true,
        locale: true,
        userId: true,
        tokenHash: true,
        turns: { where: { outcome: { not: "ERROR" } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { question: true, answer: true } },
      },
    });
    if (!found || !ownsConversation(found, caller)) throw errors.notFound();
    if (found.turns.length >= TURNS_PER_CONVERSATION) throw chatErrors.full();
    conversation = { id: found.id, locale: found.locale };
    history = found.turns.slice(-HISTORY_TURNS);
  }

  const limit = await checkChatLimit(caller);
  if (!limit.allowed) throw new ChatLimitError(limit.retryAfterSec, limit.unavailable === true);
  if ((await turnsToday()) >= settings.chatDailyLimit) throw chatErrors.budget();

  const locale = conversation?.locale ?? input.locale;
  const seen: { standalone: string | null } = { standalone: null };
  const started = Date.now();
  let thought: Thought;
  try {
    thought = await withTimeout(think(input.message, history, locale, seen), TURN_TIMEOUT_MS, () => new Error("the chat turn ran out of time"));
  } catch (err) {
    // Never the message, the question or the provider's text: an error name and a duration only.
    logger.warn("chat turn failed", { component: "chat", err: err instanceof Error ? err.name : typeof err, ms: Date.now() - started });
    thought = { verdict: { outcome: "ERROR" }, chunks: [] };
  }
  const { verdict } = thought;

  const token = conversation || caller.userId ? null : newToken();
  let saved: { conversationId: string; turn: StoredTurn };
  try {
    saved = await prisma.$transaction(async (tx) => {
      const now = new Date();
      const conversationId = conversation
        ? (await tx.chatConversation.update({ where: { id: conversation.id }, data: { lastMessageAt: now }, select: { id: true } })).id
        : (await tx.chatConversation.create({ data: { locale, userId: caller.userId, tokenHash: token?.hash ?? null, lastMessageAt: now }, select: { id: true } })).id;
      const turn = await tx.chatTurn.create({
        data: {
          conversationId,
          question: input.message,
          standaloneQuery: seen.standalone,
          outcome: verdict.outcome,
          answer: verdict.outcome === "ANSWERED" ? verdict.answer : null,
          sources: { create: sourceRows(verdict, thought.chunks) },
        },
        select: TURN_SELECT,
      });
      return { conversationId, turn };
    });
  } catch (err) {
    if (isRecordNotFound(err)) throw errors.notFound();
    // Never the error's message or stack: a Prisma message can carry the question, the rewritten question or the answer.
    logger.error("chat turn could not be saved", { component: "chat", ...failure(err) });
    throw errors.internal();
  }

  // The answer is stored (and paid for): a link that cannot be built does not fail it.
  let turn: TurnView;
  try {
    [turn] = await toTurnViews([saved.turn], locale);
  } catch (err) {
    logger.warn("chat source links failed", { component: "chat", err: failure(err).err });
    [turn] = toUnlinkedTurnViews([saved.turn]);
  }
  return { conversationId: saved.conversationId, ...(token ? { token: token.token } : {}), turn };
}
