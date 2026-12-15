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

/**
 * Whether the element with the focus is a field the person may be typing in (an input, a textarea, a select or a
 * contenteditable). The panel is not modal: an arriving answer does not take the focus from such a field on the page.
 */
export function isTypingField(element: { tagName: string; isContentEditable?: boolean } | null): boolean {
  if (!element) return false;
  return element.isContentEditable === true || ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName.toUpperCase());
}

/**
 * Whether a key closes the panel: Escape, but not one that ends a Thai (or other) composition. Safari ends one with an
 * Escape whose isComposing is false and whose keyCode is 229.
 */
export function closesOnKey(event: { key: string; isComposing: boolean; keyCode: number }): boolean {
  return event.key === "Escape" && !event.isComposing && event.keyCode !== 229;
}

/**
 * Whether a click inside the panel closes it: a plain primary click (no modifier key) on a link (`link`: the closest
 * `<a href>`, null outside one) that opens in the same tab. A modified or middle click, or a `_blank` link, opens
 * another tab and leaves the panel open. `defaultPrevented` is not looked at: next/link prevents the default of every
 * plain local click before the click reaches the panel.
 */
export function closesOnLinkClick(
  click: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean },
  link: { target: string } | null,
): boolean {
  if (!link || click.button !== 0 || click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return false;
  return link.target === "" || link.target === "_self";
}

/**
 * Whether the chat page scrolls to the newest message when the phase changes: after a send and when its answer or
 * refusal arrives, never when the page opens (so its header is not cut off).
 */
export function scrollsPage(before: ChatState["phase"], now: ChatState["phase"]): boolean {
  return before !== now && (now === "sending" || before === "sending");
}
