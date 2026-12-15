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
 * Whether a key belongs to a Thai (or other) composition in progress: the event says so, or it is Safari's, which
 * ends a composition with a key whose isComposing is false and whose keyCode is 229. Such a key neither sends nor closes.
 */
export function isComposing(event: { isComposing: boolean; keyCode: number }): boolean {
  return event.isComposing || event.keyCode === 229;
}

/** Whether a key closes the panel: Escape, but not one that ends a composition (see isComposing). */
export function closesOnKey(event: { key: string; isComposing: boolean; keyCode: number }): boolean {
  return event.key === "Escape" && !isComposing(event);
}

/** A link as the click rules see it: an `<a href>` element or its likeness. */
export interface LinkLike {
  target: string;
  getAttribute(name: string): string | null;
}

/**
 * Whether a click on a link (`link`: the closest `<a href>`, null outside one) opens it in this tab: a plain primary
 * click (no modifier key) on a link without another target and without `download`. A modified or middle click, or a
 * `_blank` link, opens another tab or window; a download stays on the page. `defaultPrevented` is not looked at:
 * next/link prevents the default of every plain local click before the click reaches the panel.
 */
export function opensInThisTab(
  click: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean },
  link: LinkLike | null,
): boolean {
  if (!link || click.button !== 0 || click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return false;
  if (link.getAttribute("download") !== null) return false;
  return link.target === "" || link.target === "_self";
}

/**
 * Whether a click inside the panel closes it: a click that opens a link in this tab (see opensInThisTab), unless the
 * link stays on this page (`#…`) or is handed to another app (`mailto:`, `tel:`).
 */
export function closesOnLinkClick(click: Parameters<typeof opensInThisTab>[0], link: LinkLike | null): boolean {
  if (!opensInThisTab(click, link)) return false;
  const href = (link?.getAttribute("href") ?? "").trim();
  return !href.startsWith("#") && !/^(mailto|tel):/i.test(href);
}

/**
 * Whether the chat page scrolls to the newest message when the phase changes: after a send and when its answer or
 * refusal arrives, never when the page opens (so its header is not cut off).
 */
export function scrollsPage(before: ChatState["phase"], now: ChatState["phase"]): boolean {
  return before !== now && (now === "sending" || before === "sending");
}

/**
 * Where Tab goes inside the full-screen panel (below 640px, where it is modal): `count` focusable elements, `index` of
 * the one with the focus (-1: the focus is outside the panel), `shift` for Shift+Tab. Returns the index to focus, or
 * null to let the browser move as usual (between two elements of the panel, or when there is nothing to focus).
 */
export function tabCycle(count: number, index: number, shift: boolean): number | null {
  if (count === 0) return null;
  if (index === -1) return shift ? count - 1 : 0;
  if (shift && index === 0) return count - 1;
  if (!shift && index === count - 1) return 0;
  return null;
}

/**
 * Whether "start a new conversation" is offered: the conversation has a turn and nothing is being sent or loaded. A
 * full conversation offers it in its own notice, so not twice.
 */
export function canStartOver(state: ChatState): boolean {
  return state.phase === "ready" && state.turns.length > 0 && !state.full;
}
