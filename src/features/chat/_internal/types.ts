import type { Locale } from "@/shared/lib/i18n/config";
import type { ChatFlag } from "./admin-query";

/** The enums ChatOutcome and ChatFeedback of prisma/schema.prisma, without importing the Prisma client. */
export type ChatOutcome = "ANSWERED" | "NO_ANSWER" | "ERROR";
export type ChatFeedback = "UP" | "DOWN";

/** An article an answer cited. `url` is null when the article is no longer public. */
export interface TurnSourceView {
  title: string;
  url: string | null;
}

/** One question and what came of it, as its owner sees it. */
export interface TurnView {
  id: string;
  question: string;
  outcome: ChatOutcome;
  /** only for ANSWERED */
  answer: string | null;
  sources: TurnSourceView[];
  feedback: ChatFeedback | null;
  createdAt: string;
}

export interface ConversationView {
  id: string;
  locale: Locale;
  turns: TurnView[];
  /** true: no further question is taken (TURNS_PER_CONVERSATION) */
  full: boolean;
}

export interface SendResult {
  conversationId: string;
  /** only when this request created a conversation of someone who is not signed in: shown once, never again */
  token?: string;
  turn: TurnView;
}

export interface MyConversation {
  id: string;
  /** the first question */
  title: string;
  turns: number;
  locale: Locale;
  lastMessageAt: string;
}

/** A row of the list as the screen gets it: `when` is lastMessageAt formatted by the server page (no Intl in the client). */
export interface MyConversationRow extends MyConversation {
  when: string;
}

export interface MyConversationPage {
  items: MyConversation[];
  total: number;
  page: number;
  pageSize: number;
}

/** A question the chatbot found nothing for, as staff read it (spec 3 §9): what was searched, or the question itself. */
export interface UnansweredRow {
  turnId: string;
  conversationId: string;
  query: string;
  locale: Locale;
  createdAt: string;
}

/** A conversation in the staff list. Never whose it is (spec 3 §2). */
export interface StaffConversationRow {
  id: string;
  /** the first question */
  title: string;
  turns: number;
  locale: Locale;
  lastMessageAt: string;
  flags: Record<ChatFlag, boolean>;
}

/** A turn as staff read it: also what was searched. */
export interface StaffTurnView extends TurnView {
  standaloneQuery: string | null;
}

/** One conversation as staff read it, without its owner. */
export interface StaffConversationView {
  id: string;
  locale: Locale;
  createdAt: string;
  lastMessageAt: string;
  turns: StaffTurnView[];
}

/** The numbers of the admin home's Chatbot card (spec 3 §9). */
export interface ChatOverview {
  enabled: boolean;
  /** questions since midnight in Bangkok, whatever came of them */
  today: number;
  dailyLimit: number;
  /**
   * today and the six days before in Bangkok, by outcome (ERROR counts only in `total`); `from` is the first of those
   * days as YYYY-MM-DD, the `from` of the unanswered list the card links to
   */
  week: { total: number; answered: number; noAnswer: number; from: string };
}
