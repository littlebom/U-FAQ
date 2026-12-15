/**
 * The one thing the chatbot hands to the ask form (spec 3 §8): a subject, through sessionStorage, read once. It is
 * here and not in a feature because the chat and the questions features must not import each other. Never a URL.
 */
const KEY = "ufaq.ask.title";

/** The ask form's subject length (TITLE_MAX of the questions feature). */
export const ASK_TITLE_MAX = 200;

function tabStorage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.sessionStorage;
  } catch {
    return undefined; // storage is blocked in this browser
  }
}

/**
 * The window event a stored subject is announced by (no detail: the subject is read with takeAskTitle). An ask form
 * already on the page, which a link to the same address does not mount again, takes it from there.
 */
export const ASK_TITLE_EVENT = "ufaq:ask-title";

/** Leave a subject for the ask form: one line, at most 200 characters, and announce it. An empty text leaves nothing. */
export function putAskTitle(
  text: string,
  storage: Storage | undefined = tabStorage(),
  target: EventTarget | undefined = typeof window === "undefined" ? undefined : window,
): void {
  const title = Array.from(text.replace(/\s+/g, " ").trim()).slice(0, ASK_TITLE_MAX).join("").trim();
  if (title === "" || !storage) return;
  try {
    storage.setItem(KEY, title);
  } catch {
    return; // The form opens empty: no worse than without the chatbot.
  }
  target?.dispatchEvent(new Event(ASK_TITLE_EVENT));
}

/** The subject left for the ask form, removed as it is read; null when there is none. */
export function takeAskTitle(storage: Storage | undefined = tabStorage()): string | null {
  if (!storage) return null;
  try {
    const title = storage.getItem(KEY);
    if (title !== null) storage.removeItem(KEY);
    return title;
  } catch {
    return null;
  }
}
