import type { Locale } from "@/shared/lib/i18n/config";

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
