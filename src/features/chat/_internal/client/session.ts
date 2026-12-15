/**
 * The tab's conversation (spec 3 §8): its id and, for someone who is not signed in, its token. sessionStorage, so it
 * ends with the tab and is never shared between tabs. Nothing of what was said is kept here.
 */
const KEY = "ufaq.chat";

export interface StoredChat {
  id: string;
  /** null: the conversation belongs to the signed-in account */
  token: string | null;
}

function tabStorage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.sessionStorage;
  } catch {
    return undefined;
  }
}

export function readStoredChat(storage: Storage | undefined = tabStorage()): StoredChat | null {
  if (!storage) return null;
  try {
    const value: unknown = JSON.parse(storage.getItem(KEY) ?? "null");
    if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
    const { id, token } = value as { id?: unknown; token?: unknown };
    if (typeof id !== "string" || id === "") return null;
    if (token !== null && (typeof token !== "string" || token === "")) return null;
    return { id, token };
  } catch {
    return null;
  }
}

export function writeStoredChat(chat: StoredChat, storage: Storage | undefined = tabStorage()): void {
  try {
    storage?.setItem(KEY, JSON.stringify({ id: chat.id, token: chat.token }));
  } catch {
    // The conversation still works in this page; it is only not found again after a page change.
  }
}

export function clearStoredChat(storage: Storage | undefined = tabStorage()): void {
  try {
    storage?.removeItem(KEY);
  } catch {
    // Nothing to forget.
  }
}

/** The window event a deleted conversation is announced by; its detail is `{ id }`. A thread showing it starts over. */
export const CHAT_DELETED_EVENT = "ufaq:chat-deleted";

/**
 * After a conversation was deleted: forget it if it is the tab's, and announce it, so a thread on this page that shows
 * it does not keep showing its turns. (The panel is not mounted on the chat pages, where the list is; the event is for
 * any thread that is.)
 */
export function forgetDeletedChat(
  id: string,
  storage: Storage | undefined = tabStorage(),
  target: EventTarget | undefined = typeof window === "undefined" ? undefined : window,
): void {
  if (readStoredChat(storage)?.id === id) clearStoredChat(storage);
  target?.dispatchEvent(new CustomEvent<{ id: string }>(CHAT_DELETED_EVENT, { detail: { id } }));
}
