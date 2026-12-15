import type { Locale } from "@/shared/lib/i18n/config";
import type { ChatFeedback, ConversationView } from "../types";
import type { ApiOutcome } from "./api";
import type { StoredChat } from "./session";
import type { ChatState } from "./state";

/**
 * What the screen does with the answer to loading the tab's conversation. Only NOT_FOUND forgets it; after any other
 * failure the id and the token stay (with no turns shown), so the next message continues the same conversation.
 */
export function afterLoad(
  stored: StoredChat,
  outcome: ApiOutcome<ConversationView>,
  locale: Locale,
): { clear: boolean; view: ConversationView | null; token: string | null } {
  if (outcome.ok) return { clear: false, view: outcome.data, token: stored.token };
  if (outcome.code === "NOT_FOUND") return { clear: true, view: null, token: null };
  return { clear: false, view: { id: stored.id, locale, turns: [], full: false }, token: stored.token };
}

/** A mark that failed is taken back only while it is still the turn's mark: a newer choice is left alone. */
export function revertsMark(now: ChatFeedback | null, set: ChatFeedback | null): boolean {
  return now === set;
}

/**
 * Whether the message box takes the focus when the phase changes. In the panel: once loaded and after every answer
 * or refusal. On the page: after a send only, so the page does not jump when it opens.
 */
export function focusOnReady(variant: "panel" | "page", before: ChatState["phase"], now: ChatState["phase"]): boolean {
  if (now !== "ready" || before === "ready") return false;
  return variant === "panel" || before === "sending";
}
