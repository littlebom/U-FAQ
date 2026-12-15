import { TURNS_PER_CONVERSATION } from "../constants";
import type { ChatFeedback, ConversationView, SendResult, TurnView } from "../types";

/** Why the last message got no turn. `failed` may be sent again; the others say when or whether to come back. */
export type Problem = { kind: "failed" } | { kind: "limited"; retryAfterSec: number } | { kind: "budget" } | { kind: "unavailable" } | { kind: "disabled" };

export interface ChatState {
  phase: "loading" | "ready" | "sending";
  conversationId: string | null;
  token: string | null;
  turns: TurnView[];
  /** the message being answered, shown while phase is "sending" */
  pending: string | null;
  /** the last message sent in this page, for the retry button */
  lastMessage: string | null;
  problem: Problem | null;
  /** no further question is taken in this conversation */
  full: boolean;
  /** the id of the request in flight; a result that carries another id came too late and is ignored */
  requestId: number | null;
}

export type ChatAction =
  | { type: "loaded"; view: ConversationView | null; token: string | null }
  | { type: "send"; message: string; requestId: number }
  | { type: "sent"; requestId: number; result: SendResult }
  | { type: "refused"; requestId: number; code: string; retryAfterSec?: number }
  | { type: "feedback"; turnId: string; feedback: ChatFeedback | null }
  | { type: "reset" };

export const initialChatState: ChatState = { phase: "loading", conversationId: null, token: null, turns: [], pending: null, lastMessage: null, problem: null, full: false, requestId: null };

const EMPTY: ChatState = { ...initialChatState, phase: "ready" };

const isFull = (turns: TurnView[]) => turns.filter((turn) => turn.outcome !== "ERROR").length >= TURNS_PER_CONVERSATION;

function problemOf(code: string, retryAfterSec: number | undefined): Problem {
  if (code === "RATE_LIMITED") return { kind: "limited", retryAfterSec: retryAfterSec ?? 60 };
  if (code === "CHAT_BUDGET_REACHED") return { kind: "budget" };
  if (code === "LIMIT_UNAVAILABLE") return { kind: "unavailable" };
  if (code === "CHAT_DISABLED") return { kind: "disabled" };
  return { kind: "failed" };
}

const inFlight = (state: ChatState, requestId: number) => state.phase === "sending" && state.requestId === requestId;

/** Everything a chat screen knows, and every way it changes (spec 3 §8). Pure: requests and storage are the hook's. */
export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "loaded":
      if (state.phase !== "loading") return state;
      return action.view ? { ...EMPTY, conversationId: action.view.id, token: action.token, turns: action.view.turns, full: action.view.full } : EMPTY;
    case "send":
      // One message at a time.
      if (state.phase !== "ready") return state;
      return { ...state, phase: "sending", pending: action.message, lastMessage: action.message, problem: null, requestId: action.requestId };
    case "sent": {
      // A result of a request made before "start over" (or any request but the one in flight) is ignored.
      if (!inFlight(state, action.requestId)) return state;
      const turns = [...state.turns, action.result.turn];
      return { ...state, phase: "ready", pending: null, problem: null, requestId: null, conversationId: action.result.conversationId, token: action.result.token ?? state.token, turns, full: isFull(turns) };
    }
    case "refused":
      if (!inFlight(state, action.requestId)) return state;
      // The server no longer knows this conversation (signed in or out since, deleted, expired): start a new one.
      if (action.code === "NOT_FOUND") return { ...EMPTY, lastMessage: state.lastMessage, problem: { kind: "failed" } };
      if (action.code === "CONVERSATION_FULL") return { ...state, phase: "ready", pending: null, problem: null, requestId: null, full: true };
      return { ...state, phase: "ready", pending: null, requestId: null, problem: problemOf(action.code, action.retryAfterSec) };
    case "feedback":
      return { ...state, turns: state.turns.map((turn) => (turn.id === action.turnId ? { ...turn, feedback: action.feedback } : turn)) };
    case "reset":
      return EMPTY;
  }
}

/** The retry button: the last message of this page failed, or its turn ended in ERROR. */
export function canRetry(state: ChatState): boolean {
  if (state.phase !== "ready" || state.lastMessage === null || state.full) return false;
  if (state.problem) return state.problem.kind === "failed";
  return state.turns.at(-1)?.outcome === "ERROR";
}
