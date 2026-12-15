# U-FAQ 3B: the chatbot in the Portal — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A visitor of the Portal talks to the chatbot from a floating button on every page or from the full page `/[locale]/chat`; a signed-in person sees, reopens and deletes their own conversations.

**Architecture:** Everything a screen knows about a conversation lives in one pure reducer (`client/state.ts`), fed by one fetch module (`client/api.ts`) and one `sessionStorage` module (`client/session.ts`); the hook `useChat` wires the three. One component, `ChatThread`, shows a conversation; the floating panel and the full page both mount it, so they show the same conversation of the tab. Server pages read the settings and the account's conversations through `@/features/chat/server` (plan 3A). No new API route and no migration.

**Tech Stack:** Next.js 16.4 (App Router, `params` are promises), React 19 client components, Tailwind with the Liyon classes of the project, lucide-react, Vitest (pure modules and `renderToStaticMarkup`; the project has no jsdom), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-15-u-faq-3-chatbot-design.md` §8 (Portal), with §5 to §7 and §11 for the API it calls. Plan 3A (`docs/superpowers/plans/2026-12-15-u-faq-3a-chat-core.md`) is merged and is the API this plan uses.

## Global Constraints

- Next.js 16: read the relevant guide in `node_modules/next/dist/docs/` before writing code that touches a Next API.
- Feature boundaries: `src/shared` never imports `src/features`; a feature is imported only through its `index.ts` (client-safe), `server.ts` (server-only) or a small public module. `src/features/questions` does not import `src/features/chat` and the reverse: the hand-over between them goes through `src/shared/lib/ask-handoff.ts`.
- Type scale classes only: `text-display/title/section/card/reading/body/note/tag/field`. No `<footer>` element. Every UI string is a message key with `th` and `en`.
- An answer of the chatbot is shown as plain text (`whitespace-pre-wrap`), never as HTML or Markdown, never through `dangerouslySetInnerHTML`. A link under an answer is a source the API returned (`url` built by the server from the database), never text of the answer.
- A person's message is never put in a URL, a log or `localStorage`. The tab keeps only the conversation id and its token, in `sessionStorage`.
- The chatbot's screens exist only while `chatEnabled` is true: the button is not rendered, and `/chat` and `/chat/<id>` answer 404.
- Database: no migration in this plan. Never `prisma migrate reset`, never `prisma migrate dev`. No Docker.
- Ports: never use or stop 3000. Dev is 3010 (leave it running). E2E is 3011, runs only in Task 4, only after removing `.next-e2e`, under `caffeinate -dims`, with the log outside the worktree. `next build` only with `NEXT_DIST_DIR=.next-e2e`. Never `npm run test:db` and E2E at the same time. Never download browsers.
- Never commit `.superpowers/`, `.claude/`, `.env`, `.local-services/`, `.next-e2e/`. Never `git stash`.
- Checks before every commit: `npx tsc --noEmit`, `npx eslint src e2e tests`, `npx vitest run`, `npm run test:db`.
- Commits end with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Decisions

1. **The hand-over to the ask form carries the person's own question, not the rewritten one.** The public API does not return `standaloneQuery` (plan 3A: it is for staff). The spec's §8 said `standalone_query`; the person's own words, cut to the ask form's 200 characters, do the same job without widening the API. The spec is amended with this plan.
2. **One conversation per tab.** `sessionStorage["ufaq.chat"]` holds `{ id, token }` (`token` null for a signed-in person). The panel and the full page read it on mount and load the conversation from the server, so both show the same one and it survives a page change. A stored conversation the server answers 404 for (signed in or out since, deleted, expired) is forgotten silently and a new one starts.
3. **`/chat/<id>` is for a signed-in person.** Someone who is not signed in has one conversation, in the tab, at `/chat`. `/chat/<id>` without a session redirects to the login page; with a session it shows the account's conversation or 404.
4. **The layout reads the settings.** `src/app/[locale]/layout.tsx` already renders at request time (`await connection()`), so reading `getChatSettings()` and `getQuestionSettings()` there makes no page more dynamic than it is (spec §16, last item: confirmed in the file).
5. **No status request before the first message.** The button shows when the chatbot is on; "the daily budget is reached" is learnt from the 503 of a send. One request fewer on every page view.
6. **An ERROR turn stays in the conversation** (it is stored) and reads "เกิดข้อผิดพลาด"; the retry button is offered only under the last thing that failed, and sends the same message again.
7. **Tests.** The reducer, the storage module and the API module are unit-tested without a DOM. Components get `renderToStaticMarkup` tests for what must hold in the markup (plain-text answer, no link from answer text, the notice). Behaviour in a browser is one E2E spec.
8. **Deleting a conversation asks once, inline** (two buttons in the row), like deleting an account does; no modal.
9. **The account card and the list are hidden while the chatbot is off.** The account API of plan 3A still lists and deletes then; a screen for that case is not worth a second code path (spec §8: the pages are 404).

## File Structure

| File | Responsibility |
|---|---|
| `src/shared/lib/ask-handoff.ts` (new) | `putAskTitle` / `takeAskTitle`: one `sessionStorage` key between the chatbot and the ask form |
| `src/features/chat/_internal/client/state.ts` (new) | `ChatState`, `chatReducer`, `initialChatState`: everything a screen knows |
| `src/features/chat/_internal/client/session.ts` (new) | the tab's conversation in `sessionStorage` |
| `src/features/chat/_internal/client/api.ts` (new) | the four requests, each answering `{ ok: true, data } \| { ok: false, code, retryAfterSec? }` |
| `src/features/chat/components/use-chat.ts` (new) | the hook: reducer + requests + storage |
| `src/features/chat/components/chat-thread.tsx` (new) | a conversation: notice, turns, states, composer |
| `src/features/chat/components/chat-launcher.tsx` (new) | the floating button and its panel |
| `src/features/chat/components/my-conversations.tsx` (new) | the account's list with delete |
| `src/features/chat/index.ts` (modify) | exports the three components |
| `src/shared/lib/i18n/messages/chat.ts` (modify) | `chat.*` keys |
| `src/app/[locale]/layout.tsx` (modify) | mounts the launcher |
| `src/app/[locale]/chat/page.tsx`, `src/app/[locale]/chat/[id]/page.tsx` (new) | the full page |
| `src/features/questions/components/portal/ask-form.tsx` (modify) | takes the handed-over subject |
| `src/features/auth/components/account-panel.tsx`, `src/app/[locale]/account/page.tsx` (modify) | the "บทสนทนาของฉัน" card |
| `e2e/chat.spec.ts` (new), `e2e/global-setup.ts`, `e2e/questions-helpers.ts` (modify) | the browser test |

---

### Task 1: What a screen knows: state, storage, requests, messages

**Files:**
- Create: `src/shared/lib/ask-handoff.ts`, `src/features/chat/_internal/client/state.ts`, `session.ts`, `api.ts`
- Modify: `src/shared/lib/i18n/messages/chat.ts`
- Test: `src/shared/lib/ask-handoff.test.ts`, `src/features/chat/_internal/client/state.test.ts`, `session.test.ts`, `api.test.ts`

**Interfaces:**
- Consumes: `TurnView`, `ConversationView`, `SendResult`, `ChatFeedback` from `../types`; `TURNS_PER_CONVERSATION`, `CHAT_TOKEN_HEADER` from `../constants`.
- Produces:

```ts
// src/shared/lib/ask-handoff.ts
export const ASK_TITLE_MAX = 200;
export function putAskTitle(text: string, storage?: Storage): void;   // cut to 200 code points; never throws
export function takeAskTitle(storage?: Storage): string | null;       // reads and removes; never throws

// client/state.ts
export type Problem = { kind: "failed" } | { kind: "limited"; retryAfterSec: number } | { kind: "budget" } | { kind: "unavailable" } | { kind: "disabled" };
export interface ChatState {
  phase: "loading" | "ready" | "sending";
  conversationId: string | null;
  token: string | null;
  turns: TurnView[];
  /** the message being answered, shown while phase is "sending" */
  pending: string | null;
  /** the last message sent, for the retry button */
  lastMessage: string | null;
  problem: Problem | null;
  full: boolean;
}
export type ChatAction =
  | { type: "loaded"; view: ConversationView | null; token: string | null }
  | { type: "send"; message: string }
  | { type: "sent"; result: SendResult }
  | { type: "refused"; code: string; retryAfterSec?: number }
  | { type: "feedback"; turnId: string; feedback: ChatFeedback | null }
  | { type: "reset" };
export const initialChatState: ChatState;
export function chatReducer(state: ChatState, action: ChatAction): ChatState;
export function canRetry(state: ChatState): boolean;

// client/session.ts
export interface StoredChat { id: string; token: string | null }
export function readStoredChat(storage?: Storage): StoredChat | null;
export function writeStoredChat(chat: StoredChat, storage?: Storage): void;
export function clearStoredChat(storage?: Storage): void;

// client/api.ts
export type ApiOutcome<T> = { ok: true; data: T } | { ok: false; code: string; retryAfterSec?: number };
export function postMessage(body: { conversationId?: string; locale: Locale; message: string }, token: string | null): Promise<ApiOutcome<SendResult>>;
export function fetchConversation(id: string, token: string | null): Promise<ApiOutcome<ConversationView>>;
export function putFeedback(turnId: string, feedback: ChatFeedback | null, token: string | null): Promise<ApiOutcome<{ id: string; feedback: ChatFeedback | null }>>;
export function deleteConversation(id: string): Promise<ApiOutcome<null>>;
```

- [ ] **Step 1: Write the failing tests**

Create `src/shared/lib/ask-handoff.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { putAskTitle, takeAskTitle } from "./ask-handoff";

function memory(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => void map.delete(key),
    setItem: (key, value) => void map.set(key, value),
  };
}

describe("the subject handed from the chatbot to the ask form", () => {
  it("is read once and then gone", () => {
    const storage = memory();
    putAskTitle("  ที่จอดรถอยู่ตรงไหน \n", storage);
    expect(takeAskTitle(storage)).toBe("ที่จอดรถอยู่ตรงไหน");
    expect(takeAskTitle(storage)).toBeNull();
    expect(storage.length).toBe(0);
  });

  it("is cut to 200 characters, on one line", () => {
    const storage = memory();
    putAskTitle(`บรรทัดแรก\nบรรทัดสอง ${"ก".repeat(300)}`, storage);
    const title = takeAskTitle(storage)!;
    expect(Array.from(title)).toHaveLength(200);
    expect(title).not.toContain("\n");
  });

  it("stores nothing for an empty text and never throws without a storage", () => {
    const storage = memory();
    putAskTitle("   ", storage);
    expect(storage.length).toBe(0);
    const broken = { ...memory(), setItem: () => { throw new Error("full"); }, getItem: () => { throw new Error("denied"); } } as Storage;
    expect(() => putAskTitle("ก", broken)).not.toThrow();
    expect(takeAskTitle(broken)).toBeNull();
  });
});
```

Create `src/features/chat/_internal/client/session.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { clearStoredChat, readStoredChat, writeStoredChat } from "./session";

function memory(seed: Record<string, string> = {}): Storage {
  const map = new Map(Object.entries(seed));
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => void map.delete(key),
    setItem: (key, value) => void map.set(key, value),
  };
}
const ID = "0b0f6f0e-0000-4000-8000-000000000001";

describe("the tab's conversation (spec 3 §8)", () => {
  it("keeps the id and the token, and forgets them", () => {
    const storage = memory();
    expect(readStoredChat(storage)).toBeNull();
    writeStoredChat({ id: ID, token: "t".repeat(43) }, storage);
    expect(readStoredChat(storage)).toEqual({ id: ID, token: "t".repeat(43) });
    writeStoredChat({ id: ID, token: null }, storage);
    expect(readStoredChat(storage)).toEqual({ id: ID, token: null });
    clearStoredChat(storage);
    expect(readStoredChat(storage)).toBeNull();
  });

  it("reads nothing from a value that is not what it wrote", () => {
    for (const raw of ["", "{", "null", "[]", '{"id":5}', '{"id":"x","token":7}', '{"token":"t"}']) {
      expect(readStoredChat(memory({ "ufaq.chat": raw })), raw).toBeNull();
    }
  });

  it("never throws when the storage refuses", () => {
    const broken = { ...memory(), getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("full"); }, removeItem: () => { throw new Error("denied"); } } as Storage;
    expect(readStoredChat(broken)).toBeNull();
    expect(() => writeStoredChat({ id: ID, token: null }, broken)).not.toThrow();
    expect(() => clearStoredChat(broken)).not.toThrow();
  });
});
```

Create `src/features/chat/_internal/client/state.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import type { TurnView } from "../types";
import { canRetry, chatReducer, initialChatState, type ChatState } from "./state";

const ID = "0b0f6f0e-0000-4000-8000-000000000001";
const turn = (id: string, outcome: TurnView["outcome"] = "ANSWERED"): TurnView => ({
  id,
  question: `q-${id}`,
  outcome,
  answer: outcome === "ANSWERED" ? `a-${id}` : null,
  sources: [],
  feedback: null,
  createdAt: "2026-12-15T03:00:00.000Z",
});
const ready: ChatState = { ...initialChatState, phase: "ready" };

describe("chatReducer (spec 3 §8)", () => {
  it("starts loading, with nothing", () => {
    expect(initialChatState).toEqual({ phase: "loading", conversationId: null, token: null, turns: [], pending: null, lastMessage: null, problem: null, full: false });
  });

  it("takes a loaded conversation, or none", () => {
    const loaded = chatReducer(initialChatState, { type: "loaded", view: { id: ID, locale: "th", turns: [turn("1")], full: false }, token: "tok" });
    expect(loaded).toMatchObject({ phase: "ready", conversationId: ID, token: "tok", turns: [turn("1")], full: false });
    expect(chatReducer(initialChatState, { type: "loaded", view: null, token: null })).toEqual(ready);
  });

  it("shows the message while it is being answered and adds the turn when it is", () => {
    const sending = chatReducer(ready, { type: "send", message: "ลงทะเบียนอย่างไร" });
    expect(sending).toMatchObject({ phase: "sending", pending: "ลงทะเบียนอย่างไร", lastMessage: "ลงทะเบียนอย่างไร", problem: null });
    const sent = chatReducer(sending, { type: "sent", result: { conversationId: ID, token: "tok", turn: turn("1") } });
    expect(sent).toMatchObject({ phase: "ready", conversationId: ID, token: "tok", pending: null, turns: [turn("1")] });
  });

  it("keeps the token it has when a later answer carries none", () => {
    const first = chatReducer(chatReducer(ready, { type: "send", message: "a" }), { type: "sent", result: { conversationId: ID, token: "tok", turn: turn("1") } });
    const second = chatReducer(chatReducer(first, { type: "send", message: "b" }), { type: "sent", result: { conversationId: ID, turn: turn("2") } });
    expect(second.token).toBe("tok");
    expect(second.turns.map((t) => t.id)).toEqual(["1", "2"]);
  });

  it("is full at 20 turns that are not errors", () => {
    const nineteen = { ...ready, conversationId: ID, turns: [...Array.from({ length: 19 }, (_, i) => turn(String(i))), turn("e", "ERROR")] };
    const sent = chatReducer(chatReducer(nineteen, { type: "send", message: "x" }), { type: "sent", result: { conversationId: ID, turn: turn("20", "NO_ANSWER") } });
    expect(sent.full).toBe(true);
    expect(chatReducer(chatReducer(nineteen, { type: "send", message: "x" }), { type: "sent", result: { conversationId: ID, turn: turn("20", "ERROR") } }).full).toBe(false);
  });

  it("turns a refusal into what the screen says", () => {
    const sending = chatReducer({ ...ready, conversationId: ID, token: "tok", turns: [turn("1")] }, { type: "send", message: "x" });
    const refused = (code: string, retryAfterSec?: number) => chatReducer(sending, { type: "refused", code, retryAfterSec });
    expect(refused("RATE_LIMITED", 120)).toMatchObject({ phase: "ready", pending: null, problem: { kind: "limited", retryAfterSec: 120 } });
    expect(refused("RATE_LIMITED").problem).toEqual({ kind: "limited", retryAfterSec: 60 });
    expect(refused("CHAT_BUDGET_REACHED").problem).toEqual({ kind: "budget" });
    expect(refused("LIMIT_UNAVAILABLE").problem).toEqual({ kind: "unavailable" });
    expect(refused("CHAT_DISABLED").problem).toEqual({ kind: "disabled" });
    expect(refused("NETWORK").problem).toEqual({ kind: "failed" });
    expect(refused("VALIDATION_ERROR").problem).toEqual({ kind: "failed" });
    expect(refused("CONVERSATION_FULL")).toMatchObject({ full: true, problem: null, turns: [turn("1")] });
  });

  it("forgets a conversation the server no longer knows, and lets the message be sent again", () => {
    const sending = chatReducer({ ...ready, conversationId: ID, token: "tok", turns: [turn("1")] }, { type: "send", message: "x" });
    const gone = chatReducer(sending, { type: "refused", code: "NOT_FOUND" });
    expect(gone).toMatchObject({ phase: "ready", conversationId: null, token: null, turns: [], problem: { kind: "failed" }, lastMessage: "x" });
    expect(canRetry(gone)).toBe(true);
  });

  it("offers a retry after a failure and after an ERROR turn, and at no other time", () => {
    expect(canRetry(ready)).toBe(false);
    const sending = chatReducer(ready, { type: "send", message: "x" });
    expect(canRetry(sending)).toBe(false);
    expect(canRetry(chatReducer(sending, { type: "refused", code: "NETWORK" }))).toBe(true);
    expect(canRetry(chatReducer(sending, { type: "refused", code: "RATE_LIMITED" }))).toBe(false);
    expect(canRetry(chatReducer(sending, { type: "sent", result: { conversationId: ID, turn: turn("1", "ERROR") } }))).toBe(true);
    expect(canRetry(chatReducer(sending, { type: "sent", result: { conversationId: ID, turn: turn("1") } }))).toBe(false);
    // An ERROR turn of an earlier visit has no message to send again.
    expect(canRetry(chatReducer(initialChatState, { type: "loaded", view: { id: ID, locale: "th", turns: [turn("1", "ERROR")], full: false }, token: null }))).toBe(false);
  });

  it("marks one answer and leaves the others", () => {
    const state = { ...ready, turns: [turn("1"), turn("2")] };
    const marked = chatReducer(state, { type: "feedback", turnId: "2", feedback: "UP" });
    expect(marked.turns.map((t) => t.feedback)).toEqual([null, "UP"]);
    expect(chatReducer(marked, { type: "feedback", turnId: "2", feedback: null }).turns[1].feedback).toBeNull();
  });

  it("starts over", () => {
    const state = { ...ready, conversationId: ID, token: "tok", turns: [turn("1")], full: true, lastMessage: "x", problem: { kind: "budget" } as const };
    expect(chatReducer(state, { type: "reset" })).toEqual(ready);
  });
});
```

Create `src/features/chat/_internal/client/api.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { deleteConversation, fetchConversation, postMessage, putFeedback } from "./api";

const ID = "0b0f6f0e-0000-4000-8000-000000000001";
const json = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
function stub(response: Response | Error) {
  const fetchMock = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
afterEach(() => vi.unstubAllGlobals());

describe("the chatbot's requests", () => {
  it("posts a message as JSON, with the token in its header and never in the URL or the body", async () => {
    const fetchMock = stub(json(201, { success: true, data: { conversationId: ID, turn: { id: "1" } } }));
    const outcome = await postMessage({ conversationId: ID, locale: "th", message: "ลงทะเบียน" }, "tok");
    expect(outcome).toEqual({ ok: true, data: { conversationId: ID, turn: { id: "1" } } });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/v1/public/chat/messages");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("x-chat-token")).toBe("tok");
    expect(JSON.parse(init.body as string)).toEqual({ conversationId: ID, locale: "th", message: "ลงทะเบียน" });
  });

  it("sends no token header when there is no token", async () => {
    const fetchMock = stub(json(201, { success: true, data: {} }));
    await postMessage({ locale: "en", message: "hi there" }, null);
    expect(new Headers((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].headers).has("x-chat-token")).toBe(false);
  });

  it("reads the code of a refusal and its Retry-After", async () => {
    stub(json(429, { success: false, error: { code: "RATE_LIMITED", message: "x" } }, { "retry-after": "90" }));
    expect(await postMessage({ locale: "th", message: "ก" }, null)).toEqual({ ok: false, code: "RATE_LIMITED", retryAfterSec: 90 });
    stub(json(503, { success: false, error: { code: "CHAT_BUDGET_REACHED", message: "x" } }));
    expect(await postMessage({ locale: "th", message: "ก" }, null)).toEqual({ ok: false, code: "CHAT_BUDGET_REACHED" });
  });

  it("answers NETWORK when the request fails and UNKNOWN for an answer it cannot read", async () => {
    stub(new TypeError("failed to fetch"));
    expect(await postMessage({ locale: "th", message: "ก" }, null)).toEqual({ ok: false, code: "NETWORK" });
    stub(new Response("<html>", { status: 502 }));
    expect(await postMessage({ locale: "th", message: "ก" }, null)).toEqual({ ok: false, code: "UNKNOWN" });
  });

  it("gets a conversation, puts a mark and deletes a conversation at the right addresses", async () => {
    let fetchMock = stub(json(200, { success: true, data: { id: ID, turns: [] } }));
    expect(await fetchConversation(ID, "tok")).toEqual({ ok: true, data: { id: ID, turns: [] } });
    expect((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[0]).toBe(`/api/v1/public/chat/conversations/${ID}`);

    fetchMock = stub(json(200, { success: true, data: { id: "t1", feedback: "UP" } }));
    expect(await putFeedback("t1", "UP", null)).toEqual({ ok: true, data: { id: "t1", feedback: "UP" } });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/v1/public/chat/turns/t1/feedback");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string)).toEqual({ feedback: "UP" });

    fetchMock = stub(json(200, { success: true }));
    expect(await deleteConversation(ID)).toEqual({ ok: true, data: null });
    expect((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[0]).toBe(`/api/v1/account/chat/conversations/${ID}`);
    expect((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].method).toBe("DELETE");
  });
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/shared/lib/ask-handoff.test.ts src/features/chat/_internal/client`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement**

Create `src/shared/lib/ask-handoff.ts`:

```ts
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

/** Leave a subject for the ask form: one line, at most 200 characters. An empty text leaves nothing. */
export function putAskTitle(text: string, storage: Storage | undefined = tabStorage()): void {
  const title = Array.from(text.replace(/\s+/g, " ").trim()).slice(0, ASK_TITLE_MAX).join("").trim();
  if (title === "" || !storage) return;
  try {
    storage.setItem(KEY, title);
  } catch {
    // The form opens empty: no worse than without the chatbot.
  }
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
```

Create `src/features/chat/_internal/client/session.ts`:

```ts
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
    if (token !== null && typeof token !== "string") return null;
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
```

Create `src/features/chat/_internal/client/state.ts`:

```ts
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
}

export type ChatAction =
  | { type: "loaded"; view: ConversationView | null; token: string | null }
  | { type: "send"; message: string }
  | { type: "sent"; result: SendResult }
  | { type: "refused"; code: string; retryAfterSec?: number }
  | { type: "feedback"; turnId: string; feedback: ChatFeedback | null }
  | { type: "reset" };

export const initialChatState: ChatState = { phase: "loading", conversationId: null, token: null, turns: [], pending: null, lastMessage: null, problem: null, full: false };

const EMPTY: ChatState = { ...initialChatState, phase: "ready" };

const isFull = (turns: TurnView[]) => turns.filter((turn) => turn.outcome !== "ERROR").length >= TURNS_PER_CONVERSATION;

function problemOf(code: string, retryAfterSec: number | undefined): Problem {
  if (code === "RATE_LIMITED") return { kind: "limited", retryAfterSec: retryAfterSec ?? 60 };
  if (code === "CHAT_BUDGET_REACHED") return { kind: "budget" };
  if (code === "LIMIT_UNAVAILABLE") return { kind: "unavailable" };
  if (code === "CHAT_DISABLED") return { kind: "disabled" };
  return { kind: "failed" };
}

/** Everything a chat screen knows, and every way it changes (spec 3 §8). Pure: requests and storage are the hook's. */
export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "loaded":
      return action.view ? { ...EMPTY, conversationId: action.view.id, token: action.token, turns: action.view.turns, full: action.view.full } : EMPTY;
    case "send":
      return { ...state, phase: "sending", pending: action.message, lastMessage: action.message, problem: null };
    case "sent": {
      const turns = [...state.turns, action.result.turn];
      return { ...state, phase: "ready", pending: null, problem: null, conversationId: action.result.conversationId, token: action.result.token ?? state.token, turns, full: isFull(turns) };
    }
    case "refused":
      // The server no longer knows this conversation (signed in or out since, deleted, expired): start a new one.
      if (action.code === "NOT_FOUND") return { ...EMPTY, lastMessage: state.lastMessage, problem: { kind: "failed" } };
      if (action.code === "CONVERSATION_FULL") return { ...state, phase: "ready", pending: null, problem: null, full: true };
      return { ...state, phase: "ready", pending: null, problem: problemOf(action.code, action.retryAfterSec) };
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
```

Create `src/features/chat/_internal/client/api.ts`:

```ts
import type { Locale } from "@/shared/lib/i18n/config";
import { CHAT_TOKEN_HEADER } from "../constants";
import type { ChatFeedback, ConversationView, SendResult } from "../types";

/** A request's answer: the data, or the API's error code (`NETWORK` when nothing came back, `UNKNOWN` for an answer that is not the API's). */
export type ApiOutcome<T> = { ok: true; data: T } | { ok: false; code: string; retryAfterSec?: number };

async function call<T>(url: string, init: RequestInit, token: string | null): Promise<ApiOutcome<T>> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined) headers.set("content-type", "application/json");
  // The token travels in a header only: never in a URL, where a log or a referrer would keep it.
  if (token) headers.set(CHAT_TOKEN_HEADER, token);
  let response: Response;
  try {
    response = await fetch(url, { ...init, headers });
  } catch {
    return { ok: false, code: "NETWORK" };
  }
  let body: { success?: boolean; data?: T; error?: { code?: string } } | null = null;
  try {
    body = (await response.json()) as typeof body;
  } catch {
    body = null;
  }
  if (response.ok && body?.success) return { ok: true, data: (body.data ?? null) as T };
  const retry = Number(response.headers.get("retry-after"));
  const code = body?.error?.code;
  return { ok: false, code: typeof code === "string" ? code : "UNKNOWN", ...(Number.isFinite(retry) && retry > 0 ? { retryAfterSec: retry } : {}) };
}

export function postMessage(body: { conversationId?: string; locale: Locale; message: string }, token: string | null): Promise<ApiOutcome<SendResult>> {
  return call("/api/v1/public/chat/messages", { method: "POST", body: JSON.stringify(body) }, token);
}

export function fetchConversation(id: string, token: string | null): Promise<ApiOutcome<ConversationView>> {
  return call(`/api/v1/public/chat/conversations/${encodeURIComponent(id)}`, { method: "GET" }, token);
}

export function putFeedback(turnId: string, feedback: ChatFeedback | null, token: string | null): Promise<ApiOutcome<{ id: string; feedback: ChatFeedback | null }>> {
  return call(`/api/v1/public/chat/turns/${encodeURIComponent(turnId)}/feedback`, { method: "PUT", body: JSON.stringify({ feedback }) }, token);
}

export function deleteConversation(id: string): Promise<ApiOutcome<null>> {
  return call(`/api/v1/account/chat/conversations/${encodeURIComponent(id)}`, { method: "DELETE" }, null);
}
```

- [ ] **Step 4: The messages**

Add to `MESSAGES` in `src/shared/lib/i18n/messages/chat.ts` (after the `cset.*` keys; change the file's doc comment to "…plan 3B adds the Portal's `chat.*` keys; plan 3C adds the admin's."):

```ts
  "chat.open": { th: "ถามผู้ช่วยอัตโนมัติ", en: "Ask the assistant" },
  "chat.close": { th: "ปิดหน้าต่างผู้ช่วย", en: "Close the assistant" },
  "chat.title": { th: "ผู้ช่วยอัตโนมัติ", en: "Assistant" },
  "chat.fullPage": { th: "เปิดเต็มหน้า", en: "Open as a page" },
  "chat.notice": {
    th: "ผู้ช่วยอัตโนมัตินี้ตอบจากบทความในเว็บนี้เท่านั้น คำตอบอาจผิดได้ โปรดอย่าพิมพ์ข้อมูลส่วนตัว",
    en: "This automatic assistant answers only from the articles on this site. An answer may be wrong. Please do not type personal information.",
  },
  "chat.notice.policy": { th: "นโยบายความเป็นส่วนตัว", en: "Privacy policy" },
  "chat.log": { th: "บทสนทนา", en: "Conversation" },
  "chat.you": { th: "คุณ", en: "You" },
  "chat.assistant": { th: "ผู้ช่วย", en: "Assistant" },
  "chat.loading": { th: "กำลังโหลดบทสนทนา…", en: "Loading the conversation…" },
  "chat.thinking": { th: "กำลังหาคำตอบ…", en: "Looking for an answer…" },
  "chat.sources": { th: "อ้างอิงจากบทความ", en: "From these articles" },
  "chat.source.gone": { th: "(ไม่เผยแพร่แล้ว)", en: "(no longer published)" },
  "chat.feedback.label": { th: "คำตอบนี้มีประโยชน์หรือไม่", en: "Was this answer useful?" },
  "chat.feedback.up": { th: "มีประโยชน์", en: "Useful" },
  "chat.feedback.down": { th: "ไม่มีประโยชน์", en: "Not useful" },
  "chat.noAnswer": { th: "ไม่พบข้อมูลเรื่องนี้ในบทความ", en: "The articles have nothing on this." },
  "chat.askStaff": { th: "ส่งคำถามถึงเจ้าหน้าที่", en: "Send the question to staff" },
  "chat.error": { th: "เกิดข้อผิดพลาด ยังไม่ได้คำตอบ", en: "Something went wrong and there is no answer yet." },
  "chat.retry": { th: "ลองใหม่", en: "Try again" },
  "chat.limited": { th: "คุณส่งข้อความถี่เกินไป ลองใหม่ได้ในอีก {minutes} นาที", en: "You are sending messages too fast. Try again in {minutes} minutes." },
  "chat.unavailable": { th: "ผู้ช่วยใช้ไม่ได้ชั่วคราว กรุณาลองใหม่ภายหลัง", en: "The assistant is unavailable for the moment. Please try again later." },
  "chat.budget": { th: "ผู้ช่วยปิดชั่วคราวสำหรับวันนี้ กรุณาลองใหม่พรุ่งนี้", en: "The assistant is closed for today. Please try again tomorrow." },
  "chat.budget.search": { th: "ค้นหาบทความ", en: "Search the articles" },
  "chat.disabled": { th: "ขณะนี้ผู้ช่วยปิดอยู่", en: "The assistant is switched off at the moment." },
  "chat.full": { th: "บทสนทนานี้ครบ 20 คำถามแล้ว", en: "This conversation has reached 20 questions." },
  "chat.new": { th: "เริ่มบทสนทนาใหม่", en: "Start a new conversation" },
  "chat.input.label": { th: "ข้อความถึงผู้ช่วย", en: "Message to the assistant" },
  "chat.input.placeholder": { th: "พิมพ์คำถามของคุณ", en: "Type your question" },
  "chat.input.count": { th: "{count} / 500", en: "{count} / 500" },
  "chat.send": { th: "ส่ง", en: "Send" },
  "chat.page.title": { th: "ผู้ช่วยอัตโนมัติ", en: "Assistant" },
  "chat.page.sub": { th: "ถามเรื่องที่อยู่ในบทความของเว็บนี้", en: "Ask about what the articles on this site cover." },
  "chat.mine.title": { th: "บทสนทนาของฉัน", en: "My conversations" },
  "chat.mine.sub": { th: "บทสนทนาถูกลบอัตโนมัติหลัง 90 วันนับจากข้อความล่าสุด", en: "A conversation is deleted automatically 90 days after its last message." },
  "chat.mine.empty": { th: "ยังไม่มีบทสนทนา", en: "No conversations yet." },
  "chat.mine.turns": { th: "{count} คำถาม", en: "{count} questions" },
  "chat.mine.delete": { th: "ลบ", en: "Delete" },
  "chat.mine.delete.of": { th: "ลบบทสนทนา: {title}", en: "Delete the conversation: {title}" },
  "chat.mine.delete.ask": { th: "ลบบทสนทนานี้ถาวร?", en: "Delete this conversation for good?" },
  "chat.mine.delete.confirm": { th: "ลบ", en: "Delete" },
  "chat.mine.delete.cancel": { th: "ยกเลิก", en: "Cancel" },
  "chat.mine.delete.failed": { th: "ลบไม่สำเร็จ กรุณาลองใหม่", en: "Could not delete. Please try again." },
  "chat.mine.pager.label": { th: "หน้าของรายการบทสนทนา", en: "Pages of the conversation list" },
  "chat.mine.pager.prev": { th: "ก่อนหน้า", en: "Previous" },
  "chat.mine.pager.next": { th: "ถัดไป", en: "Next" },
  "chat.mine.pager.at": { th: "หน้า {page} จาก {total}", en: "Page {page} of {total}" },
  "chat.mine.back": { th: "กลับไปหน้าผู้ช่วย", en: "Back to the assistant" },
  "account.chat.title": { th: "บทสนทนาของฉัน", en: "My conversations" },
  "account.chat.body": { th: "ดูและลบบทสนทนากับผู้ช่วยอัตโนมัติของคุณ", en: "See and delete your conversations with the assistant." },
  "account.chat.open": { th: "เปิดบทสนทนาของฉัน", en: "Open my conversations" },
```

Check how the project's `t()` fills a `{name}` placeholder (`src/shared/lib/i18n/translate.ts`, e.g. `myq.pager.at`) and that a message test forbids a key defined in two slices; if `account.*` keys must live in the auth slice, move the three `account.chat.*` keys there.

- [ ] **Step 5: Run the tests**

Run: `npx vitest run && npx tsc --noEmit && npx eslint src`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/shared/lib/ask-handoff.ts src/shared/lib/ask-handoff.test.ts src/features/chat/_internal/client src/shared/lib/i18n/messages
git commit -m "feat(3B): what a chat screen knows: its state, the tab's conversation, the requests and the messages

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: The conversation on screen: the thread, the floating panel, the page, the hand-over

**Files:**
- Create: `src/features/chat/components/use-chat.ts`, `chat-thread.tsx`, `chat-launcher.tsx`, `src/app/[locale]/chat/page.tsx`
- Modify: `src/features/chat/index.ts`, `src/app/[locale]/layout.tsx`, `src/features/questions/components/portal/ask-form.tsx`
- Test: `src/features/chat/components/chat-thread.test.tsx`

**Interfaces:**
- Consumes: Task 1's modules; `getChatSettings`, `getQuestionSettings`, `getSettings`, `siteNameOf` from `@/features/settings/server`; `useT`, `useLocale` from `@/shared/lib/i18n/client`; `BTN_PRIMARY`, `BTN_SECONDARY`, `FOCUS_RING` from `@/shared/components/ui`; `PortalHeader`, `PortalFooter`.
- Produces:

```ts
// use-chat.ts
export interface Chat {
  state: ChatState;
  send(message: string): void;
  retry(): void;
  mark(turnId: string, feedback: ChatFeedback | null): void;
  startOver(): void;
}
export function useChat(initial?: ConversationView): Chat;

// chat-thread.tsx
export function ChatThread(props: { askAllowed: boolean; variant: "panel" | "page"; initial?: ConversationView }): JSX.Element;
/** the part without the hook, for tests and for nothing else */
export function ChatThreadView(props: { chat: Chat; askAllowed: boolean; variant: "panel" | "page" }): JSX.Element;

// chat-launcher.tsx
export function ChatLauncher(props: { askAllowed: boolean }): JSX.Element | null;
```

- [ ] **Step 1: Write the failing test**

Create `src/features/chat/components/chat-thread.test.tsx` (static markup, as `my-questions-list.test.tsx` does; wrap in the `I18nProvider` because the view calls `useT`):

```tsx
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "@/shared/lib/i18n/client";
import { initialChatState, type ChatState } from "../_internal/client/state";
import type { TurnView } from "../_internal/types";
import { ChatThreadView } from "./chat-thread";
import type { Chat } from "./use-chat";

const turn = (over: Partial<TurnView>): TurnView => ({ id: "t1", question: "ลงทะเบียนอย่างไร", outcome: "ANSWERED", answer: "ทำที่เว็บทะเบียน", sources: [], feedback: null, createdAt: "2026-12-15T03:00:00.000Z", ...over });
const chat = (state: Partial<ChatState>): Chat => ({ state: { ...initialChatState, phase: "ready", ...state }, send: () => undefined, retry: () => undefined, mark: () => undefined, startOver: () => undefined });
const render = (state: Partial<ChatState>, askAllowed = true, locale: "th" | "en" = "th") =>
  renderToStaticMarkup(
    <I18nProvider locale={locale}>
      <ChatThreadView chat={chat(state)} askAllowed={askAllowed} variant="panel" />
    </I18nProvider>,
  );

describe("the chat thread (spec 3 §8)", () => {
  it("opens with the notice and a link to the privacy policy", () => {
    const html = render({});
    expect(html).toContain("คำตอบอาจผิดได้");
    expect(html).toContain('href="/th/privacy"');
    expect(render({}, true, "en")).toContain('href="/en/privacy"');
  });

  it("shows an answer as plain text: markup in it is escaped and a URL in it is not a link", () => {
    const html = render({ turns: [turn({ answer: '<img src=x onerror=alert(1)> ดูที่ https://evil.example\n[ลิงก์](https://evil.example)' })] });
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
    expect(html).not.toContain('href="https://evil.example"');
    expect(html).toContain("whitespace-pre-wrap");
  });

  it("lists the sources the API returned: a link when there is a URL, the title alone when there is none", () => {
    const html = render({ turns: [turn({ sources: [{ title: "การลงทะเบียนเรียน", url: "/th/a/reg-abc" }, { title: "บทความเก่า", url: null }] })] });
    expect(html).toContain('href="/th/a/reg-abc"');
    expect(html).toContain("การลงทะเบียนเรียน");
    expect(html).toContain("บทความเก่า");
    expect(html).toContain("(ไม่เผยแพร่แล้ว)");
    expect((html.match(/<a /g) ?? []).length).toBe(2); // the policy link and one source
  });

  it("offers 👍 and 👎 under an answer only, with the pressed one marked", () => {
    const html = render({ turns: [turn({ feedback: "UP" })] });
    expect(html).toMatch(/aria-pressed="true"[^>]*aria-label="มีประโยชน์"|aria-label="มีประโยชน์"[^>]*aria-pressed="true"/);
    expect(html).toMatch(/aria-pressed="false"[^>]*aria-label="ไม่มีประโยชน์"|aria-label="ไม่มีประโยชน์"[^>]*aria-pressed="false"/);
    expect(render({ turns: [turn({ outcome: "NO_ANSWER", answer: null })] })).not.toContain("aria-pressed");
  });

  it("says nothing was found and offers the ask form, unless questions are closed", () => {
    const state = { turns: [turn({ outcome: "NO_ANSWER" as const, answer: null })] };
    expect(render(state)).toContain("ไม่พบข้อมูลเรื่องนี้ในบทความ");
    expect(render(state)).toContain("ส่งคำถามถึงเจ้าหน้าที่");
    expect(render(state, false)).toContain("ไม่พบข้อมูลเรื่องนี้ในบทความ");
    expect(render(state, false)).not.toContain("ส่งคำถามถึงเจ้าหน้าที่");
  });

  it("offers a retry after an ERROR turn of this page, and not for one of an earlier visit", () => {
    const turns = [turn({ outcome: "ERROR", answer: null })];
    expect(render({ turns, lastMessage: "ลงทะเบียนอย่างไร" })).toContain("ลองใหม่");
    const earlier = render({ turns });
    expect(earlier).toContain("เกิดข้อผิดพลาด");
    expect(earlier).not.toContain("ลองใหม่");
  });

  it("shows each refusal in its own words and keeps the box closed when nothing can be sent", () => {
    expect(render({ problem: { kind: "limited", retryAfterSec: 125 } })).toContain("อีก 3 นาที");
    const budget = render({ problem: { kind: "budget" } });
    expect(budget).toContain("กรุณาลองใหม่พรุ่งนี้");
    expect(budget).toContain('href="/th/search"');
    expect(render({ problem: { kind: "unavailable" } })).toContain("ใช้ไม่ได้ชั่วคราว");
    const full = render({ full: true, turns: [turn({})] });
    expect(full).toContain("ครบ 20 คำถามแล้ว");
    expect(full).toContain("เริ่มบทสนทนาใหม่");
    expect(full).not.toContain("<textarea");
    expect(render({ problem: { kind: "disabled" } })).not.toContain("<textarea");
  });

  it("shows the question being answered, and closes the box while it waits", () => {
    const html = render({ phase: "sending", pending: "ค่าเทอมเท่าไร" });
    expect(html).toContain("ค่าเทอมเท่าไร");
    expect(html).toContain("กำลังหาคำตอบ");
    expect(html).toMatch(/<textarea[^>]*disabled/);
  });
});
```

If `/th/search` is not the search page's path, use the real one (`src/app/[locale]/search/page.tsx` exists; the page takes `?q=`).

Run: `npx vitest run src/features/chat/components`
Expected: FAIL (module not found).

- [ ] **Step 2: The hook**

Create `src/features/chat/components/use-chat.ts`:

```ts
"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import { useLocale } from "@/shared/lib/i18n/client";
import { fetchConversation, postMessage, putFeedback } from "../_internal/client/api";
import { clearStoredChat, readStoredChat, writeStoredChat } from "../_internal/client/session";
import { canRetry, chatReducer, initialChatState, type ChatState } from "../_internal/client/state";
import type { ChatFeedback, ConversationView } from "../_internal/types";

export interface Chat {
  state: ChatState;
  send(message: string): void;
  retry(): void;
  mark(turnId: string, feedback: ChatFeedback | null): void;
  startOver(): void;
}

/**
 * The tab's conversation with the chatbot (spec 3 §8). Without `initial` it finds the conversation of the tab in
 * sessionStorage and loads it from the server; with `initial` (a signed-in person's conversation, rendered by the
 * server) it takes that one and makes it the tab's. The panel and the full page both use this, so they agree.
 */
export function useChat(initial?: ConversationView): Chat {
  const locale = useLocale();
  const [state, dispatch] = useReducer(chatReducer, initialChatState);
  // The latest state for callbacks that must not be re-created on every change.
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  }, [state]);

  useEffect(() => {
    let cancelled = false;
    if (initial) {
      writeStoredChat({ id: initial.id, token: null });
      dispatch({ type: "loaded", view: initial, token: null });
      return;
    }
    const stored = readStoredChat();
    if (!stored) {
      dispatch({ type: "loaded", view: null, token: null });
      return;
    }
    void fetchConversation(stored.id, stored.token).then((outcome) => {
      if (cancelled) return;
      // Not found (signed in or out since, deleted, expired) or unreadable: forget it and start a new one.
      if (!outcome.ok && outcome.code !== "NETWORK") clearStoredChat();
      dispatch({ type: "loaded", view: outcome.ok ? outcome.data : null, token: outcome.ok ? stored.token : null });
    });
    return () => {
      cancelled = true;
    };
    // `initial` is a server-rendered value of this page: one load per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = useCallback(
    (message: string) => {
      const text = message.trim();
      const now = latest.current;
      if (text === "" || now.phase !== "ready" || now.full) return;
      dispatch({ type: "send", message: text });
      void postMessage({ ...(now.conversationId ? { conversationId: now.conversationId } : {}), locale, message: text }, now.token).then((outcome) => {
        if (outcome.ok) {
          writeStoredChat({ id: outcome.data.conversationId, token: outcome.data.token ?? now.token });
          dispatch({ type: "sent", result: outcome.data });
          return;
        }
        if (outcome.code === "NOT_FOUND") clearStoredChat();
        dispatch({ type: "refused", code: outcome.code, retryAfterSec: outcome.retryAfterSec });
      });
    },
    [locale],
  );

  const retry = useCallback(() => {
    const now = latest.current;
    if (canRetry(now) && now.lastMessage) send(now.lastMessage);
  }, [send]);

  const mark = useCallback((turnId: string, feedback: ChatFeedback | null) => {
    const before = latest.current.turns.find((turn) => turn.id === turnId)?.feedback ?? null;
    dispatch({ type: "feedback", turnId, feedback });
    void putFeedback(turnId, feedback, latest.current.token).then((outcome) => {
      // The mark did not reach the server: show what the server has.
      if (!outcome.ok) dispatch({ type: "feedback", turnId, feedback: before });
    });
  }, []);

  const startOver = useCallback(() => {
    clearStoredChat();
    dispatch({ type: "reset" });
  }, []);

  return { state, send, retry, mark, startOver };
}
```

Check the project's ESLint rules for refs and effects (React 19's `react-hooks` plugin may refuse `latest.current = state` outside an effect, which is why it is inside one here, and may refuse a `dispatch` directly in an effect body: if it does, follow what the rule's message asks and keep the behaviour: one load per mount, `loaded` exactly once).

- [ ] **Step 3: The thread**

Create `src/features/chat/components/chat-thread.tsx`:

```tsx
"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { SendHorizontal, ThumbsDown, ThumbsUp } from "lucide-react";
import { BTN_PRIMARY, BTN_SECONDARY, FOCUS_RING } from "@/shared/components/ui";
import { putAskTitle } from "@/shared/lib/ask-handoff";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { canRetry } from "../_internal/client/state";
import { MESSAGE_MAX_CHARS } from "../_internal/constants";
import type { ConversationView, TurnView } from "../_internal/types";
import { useChat, type Chat } from "./use-chat";

/** From this many characters the counter shows. */
const COUNT_FROM = 400;

const LINK = `font-semibold text-brand-ink hover:underline ${FOCUS_RING}`;
const BUBBLE_YOU = "max-w-[85%] self-end whitespace-pre-wrap rounded-[14px] bg-brand-deep px-3.5 py-2 text-body text-on-brand [overflow-wrap:anywhere]";
const BUBBLE_BOT = "flex max-w-[92%] flex-col gap-2 self-start rounded-[14px] bg-soft px-3.5 py-2.5 text-body text-ink";
const NOTE = "self-start rounded-[12px] border border-line bg-surface px-3.5 py-2.5 text-body text-ink-2";

function Turn({ turn, chat, askAllowed, last }: { turn: TurnView; chat: Chat; askAllowed: boolean; last: boolean }) {
  const t = useT();
  const locale = useLocale();
  const pressed = (value: "UP" | "DOWN") => turn.feedback === value;
  const toggle = (value: "UP" | "DOWN") => chat.mark(turn.id, pressed(value) ? null : value);
  const mark = (on: boolean) =>
    `inline-flex size-8 items-center justify-center rounded-[10px] border border-line ${on ? "bg-brand-deep text-on-brand" : "bg-surface text-ink-2 hover:bg-soft"} ${FOCUS_RING}`;

  return (
    <>
      <p className={BUBBLE_YOU} lang={undefined}>
        <span className="sr-only">{t("chat.you")}: </span>
        {turn.question}
      </p>
      {turn.outcome === "ANSWERED" ? (
        <div className={BUBBLE_BOT} data-testid="chat-answer">
          <span className="sr-only">{t("chat.assistant")}: </span>
          {/* Plain text on purpose: never HTML, never Markdown, and a URL in it is not a link (spec 3 §8). */}
          <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{turn.answer}</p>
          {turn.sources.length > 0 ? (
            <div className="flex flex-col gap-1 border-t border-line pt-2 text-note">
              <span className="font-semibold text-ink-2">{t("chat.sources")}</span>
              <ul className="flex flex-col gap-0.5">
                {turn.sources.map((source, index) => (
                  <li key={index}>
                    {source.url ? (
                      <Link href={source.url} className={LINK}>
                        {source.title}
                      </Link>
                    ) : (
                      <span className="text-ink-muted">
                        {source.title} {t("chat.source.gone")}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="flex items-center gap-1.5" role="group" aria-label={t("chat.feedback.label")}>
            <button type="button" className={mark(pressed("UP"))} aria-pressed={pressed("UP")} aria-label={t("chat.feedback.up")} onClick={() => toggle("UP")}>
              <ThumbsUp aria-hidden className="size-4" />
            </button>
            <button type="button" className={mark(pressed("DOWN"))} aria-pressed={pressed("DOWN")} aria-label={t("chat.feedback.down")} onClick={() => toggle("DOWN")}>
              <ThumbsDown aria-hidden className="size-4" />
            </button>
          </div>
        </div>
      ) : turn.outcome === "NO_ANSWER" ? (
        <div className={`${NOTE} flex flex-col gap-2`} data-testid="chat-no-answer">
          <p>{t("chat.noAnswer")}</p>
          {askAllowed ? (
            <Link href={`/${locale}/ask`} className={`${BTN_SECONDARY} self-start`} onClick={() => putAskTitle(turn.question)}>
              {t("chat.askStaff")}
            </Link>
          ) : null}
        </div>
      ) : (
        <div className={`${NOTE} flex flex-col gap-2`} data-testid="chat-error">
          <p>{t("chat.error")}</p>
          {last && canRetry(chat.state) ? (
            <button type="button" className={`${BTN_SECONDARY} self-start`} onClick={chat.retry}>
              {t("chat.retry")}
            </button>
          ) : null}
        </div>
      )}
    </>
  );
}

/** A conversation with the chatbot, without the hook: what is shown for a state. */
export function ChatThreadView({ chat, askAllowed, variant }: { chat: Chat; askAllowed: boolean; variant: "panel" | "page" }) {
  const t = useT();
  const locale = useLocale();
  const inputId = useId();
  const countId = useId();
  const [draft, setDraft] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const { state } = chat;
  const count = Array.from(draft).length;
  const tooLong = count > MESSAGE_MAX_CHARS;
  const closed = state.full || state.problem?.kind === "disabled" || state.problem?.kind === "budget";

  // Keep the newest message in view.
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [state.turns.length, state.pending, state.problem]);

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (state.phase !== "ready" || tooLong || draft.trim() === "") return;
    chat.send(draft);
    setDraft("");
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends, Shift+Enter is a new line; never while a Thai or other composition is open.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) submit(event);
  };

  return (
    <div className={`flex min-h-0 flex-col ${variant === "panel" ? "h-full" : "min-h-[28rem] rounded-[16px] border border-line bg-surface"}`} data-testid="chat-thread">
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4" role="log" aria-live="polite" aria-label={t("chat.log")}>
        <p className="text-note text-ink-muted">
          {t("chat.notice")}{" "}
          <Link href={`/${locale}/privacy`} className={LINK}>
            {t("chat.notice.policy")}
          </Link>
        </p>
        {state.phase === "loading" ? <p className="text-note text-ink-muted">{t("chat.loading")}</p> : null}
        {state.turns.map((turn, index) => (
          <Turn key={turn.id} turn={turn} chat={chat} askAllowed={askAllowed} last={index === state.turns.length - 1 && !state.problem} />
        ))}
        {state.pending !== null ? (
          <>
            <p className={BUBBLE_YOU}>{state.pending}</p>
            <p className={`${NOTE} motion-safe:animate-pulse`} data-testid="chat-thinking">
              {t("chat.thinking")}
            </p>
          </>
        ) : null}
        {state.problem?.kind === "failed" ? (
          <div className={`${NOTE} flex flex-col gap-2`} role="alert" data-testid="chat-error">
            <p>{t("chat.error")}</p>
            {canRetry(state) ? (
              <button type="button" className={`${BTN_SECONDARY} self-start`} onClick={chat.retry}>
                {t("chat.retry")}
              </button>
            ) : null}
          </div>
        ) : null}
        {state.problem?.kind === "limited" ? (
          <p className={NOTE} role="alert" data-testid="chat-limited">
            {t("chat.limited", { minutes: Math.max(1, Math.ceil(state.problem.retryAfterSec / 60)) })}
          </p>
        ) : null}
        {state.problem?.kind === "unavailable" ? (
          <p className={NOTE} role="alert">
            {t("chat.unavailable")}
          </p>
        ) : null}
        {state.problem?.kind === "budget" ? (
          <p className={NOTE} role="alert" data-testid="chat-budget">
            {t("chat.budget")}{" "}
            <Link href={`/${locale}/search`} className={LINK}>
              {t("chat.budget.search")}
            </Link>
          </p>
        ) : null}
        {state.problem?.kind === "disabled" ? (
          <p className={NOTE} role="alert">
            {t("chat.disabled")}
          </p>
        ) : null}
        {state.full ? (
          <div className={`${NOTE} flex flex-col gap-2`} data-testid="chat-full">
            <p>{t("chat.full")}</p>
            <button type="button" className={`${BTN_SECONDARY} self-start`} onClick={chat.startOver}>
              {t("chat.new")}
            </button>
          </div>
        ) : null}
        <div ref={end} />
      </div>
      {closed ? null : (
        <form onSubmit={submit} className="flex items-end gap-2 border-t border-line px-4 py-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <label htmlFor={inputId} className="sr-only">
              {t("chat.input.label")}
            </label>
            <textarea
              id={inputId}
              className="input max-h-40 min-h-10 w-full resize-none py-2"
              rows={2}
              value={draft}
              placeholder={t("chat.input.placeholder")}
              disabled={state.phase !== "ready"}
              aria-invalid={tooLong || undefined}
              aria-describedby={count >= COUNT_FROM ? countId : undefined}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
              data-testid="chat-input"
            />
            {count >= COUNT_FROM ? (
              <span id={countId} className={`text-note ${tooLong ? "font-semibold text-[var(--tone-red-ink)]" : "text-ink-muted"}`}>
                {t("chat.input.count", { count })}
              </span>
            ) : null}
          </div>
          <button type="submit" className={`${BTN_PRIMARY} px-3`} disabled={state.phase !== "ready" || tooLong || draft.trim() === ""} aria-label={t("chat.send")}>
            <SendHorizontal aria-hidden className="size-4" />
          </button>
        </form>
      )}
    </div>
  );
}

/** A conversation with the chatbot (spec 3 §8): the same component in the floating panel and on the full page. */
export function ChatThread({ askAllowed, variant, initial }: { askAllowed: boolean; variant: "panel" | "page"; initial?: ConversationView }) {
  const chat = useChat(initial);
  return <ChatThreadView chat={chat} askAllowed={askAllowed} variant={variant} />;
}
```

Notes for the implementer: remove the stray `lang={undefined}` on the first bubble (it is a no-op). Check that `--tone-red-ink`, `bg-soft`, `bg-surface`, `border-line`, `text-on-brand`, `bg-brand-deep` and the `.input` class exist as other components use them (`ask-form.tsx`, `account-panel.tsx`); use what those files use. The test "the policy link and one source" counts `<a ` tags: with `askAllowed` true and an ANSWERED turn there are exactly two.

- [ ] **Step 4: The floating button and its panel**

Create `src/features/chat/components/chat-launcher.tsx`:

```tsx
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Maximize2, MessageCircle, X } from "lucide-react";
import { FOCUS_RING } from "@/shared/components/ui";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { ChatThread } from "./chat-thread";

/** Pages without the button: the sign-in page, and the chat page itself (spec 3 §8). */
const HIDDEN = /^\/(th|en)\/(login|chat)(\/|$)/;

const ICON_BUTTON = `inline-flex size-9 items-center justify-center rounded-[10px] text-ink-2 hover:bg-soft ${FOCUS_RING}`;

/**
 * The chatbot's floating button, bottom right of every Portal page, and the panel it opens. Below 640px the panel
 * covers the screen. The layout renders this only while the chatbot is on.
 */
export function ChatLauncher({ askAllowed }: { askAllowed: boolean }) {
  const t = useT();
  const locale = useLocale();
  const pathname = usePathname();
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  // A link inside the panel (a source, the ask form, the full page) changes the page: the panel closes.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLTextAreaElement>("textarea")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        opener.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  if (HIDDEN.test(pathname ?? "")) return null;

  return (
    <>
      {open ? (
        <div
          ref={panel}
          role="dialog"
          aria-labelledby={titleId}
          className="fixed inset-0 z-50 flex flex-col bg-surface sm:inset-auto sm:bottom-24 sm:right-6 sm:h-[min(640px,calc(100dvh-8rem))] sm:w-[400px] sm:rounded-[16px] sm:border sm:border-line sm:shadow-[var(--shadow-float)]"
          data-testid="chat-panel"
        >
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
            <h2 id={titleId} className="text-card font-bold text-ink">
              {t("chat.title")}
            </h2>
            <div className="flex items-center gap-1">
              <Link href={`/${locale}/chat`} className={ICON_BUTTON} aria-label={t("chat.fullPage")} title={t("chat.fullPage")}>
                <Maximize2 aria-hidden className="size-4" />
              </Link>
              <button
                type="button"
                className={ICON_BUTTON}
                aria-label={t("chat.close")}
                onClick={() => {
                  setOpen(false);
                  opener.current?.focus();
                }}
              >
                <X aria-hidden className="size-4" />
              </button>
            </div>
          </div>
          <div className="min-h-0 flex-1">
            <ChatThread askAllowed={askAllowed} variant="panel" />
          </div>
        </div>
      ) : null}
      <button
        ref={opener}
        type="button"
        className={`fixed bottom-6 right-6 z-40 inline-flex size-14 items-center justify-center rounded-full bg-brand-deep text-on-brand shadow-[var(--shadow-float)] hover:brightness-110 ${FOCUS_RING} ${open ? "max-sm:hidden" : ""}`}
        aria-label={open ? t("chat.close") : t("chat.open")}
        aria-expanded={open}
        onClick={() => setOpen((now) => !now)}
        data-testid="chat-launcher"
      >
        {open ? <X aria-hidden className="size-6" /> : <MessageCircle aria-hidden className="size-6" />}
      </button>
    </>
  );
}
```

Notes: if the React lint rule refuses `setOpen(false)` in an effect on `pathname`, close the panel instead in an `onClick` on the panel's links (pass an `onNavigate` prop down to `ChatThread`), keeping the behaviour "a link in the panel closes it". Check that `--shadow-float` exists (the settings cards use it). The panel is not a modal: the page behind stays usable on a wide screen, so there is no focus trap and no `aria-modal`.

`src/features/chat/index.ts`: add

```ts
export { ChatLauncher } from "./components/chat-launcher";
export { ChatThread } from "./components/chat-thread";
```

- [ ] **Step 5: Mount it in the layout**

`src/app/[locale]/layout.tsx`: import `ChatLauncher` from `@/features/chat` and `getChatSettings`, `getQuestionSettings` from `@/features/settings/server`; after the site name is read:

```tsx
  // Both never throw: a settings table that cannot be read means "off" and "closed".
  const [{ chatEnabled }, { questionMode }] = await Promise.all([getChatSettings(), getQuestionSettings()]);
```

and inside `<I18nProvider>`, after `{children}`:

```tsx
            {chatEnabled ? <ChatLauncher askAllowed={questionMode !== "CLOSED"} /> : null}
```

Confirm in `src/features/settings` that `getQuestionSettings()` cannot throw; if it can, wrap that one call so a failure reads as `CLOSED`.

- [ ] **Step 6: The full page**

Create `src/app/[locale]/chat/page.tsx`:

```tsx
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ChatThread } from "@/features/chat";
import { getChatSettings, getQuestionSettings, getSettings, siteNameOf } from "@/features/settings/server";
import { PortalFooter } from "@/shared/components/portal-footer";
import { PortalHeader } from "@/shared/components/portal-header";
import { isLocale } from "@/shared/lib/i18n/config";
import { makeT, translate } from "@/shared/lib/i18n/translate";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: `${translate(locale, "chat.page.title")} | ${siteNameOf(await getSettings(), locale)}`, robots: { index: false, follow: true } };
}

/** /[locale]/chat (spec 3 §8): the tab's conversation with the chatbot on a page of its own. 404 while the chatbot is off. */
export default async function ChatPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const [{ chatEnabled }, { questionMode }, settings] = await Promise.all([getChatSettings(), getQuestionSettings(), getSettings()]);
  if (!chatEnabled) notFound();
  const t = makeT(locale);

  return (
    <>
      <PortalHeader locale={locale} />
      <main className="page pb-16">
        <div className="page-head">
          <Link href={`/${locale}`} className="back">
            <ArrowLeft aria-hidden />
            {t("portal.back.home")}
          </Link>
          <div className="head-row">
            <h1>{t("chat.page.title")}</h1>
          </div>
          <p className="sec-sub text-body">{t("chat.page.sub")}</p>
        </div>
        <div className="mt-6 max-w-[800px]">
          <ChatThread askAllowed={questionMode !== "CLOSED"} variant="page" />
        </div>
      </main>
      <PortalFooter locale={locale} contactEmail={settings.contactEmail} />
    </>
  );
}
```

- [ ] **Step 7: The ask form takes the subject**

`src/features/questions/components/portal/ask-form.tsx`: import `takeAskTitle` from `@/shared/lib/ask-handoff`, and add next to the other effects:

```tsx
  // A subject handed over by the chatbot (spec 3 §8): read once, then gone from the tab's storage.
  useEffect(() => {
    const handed = takeAskTitle();
    if (handed) setTitle(handed);
  }, []);
```

If the lint rule refuses a `setState` in an effect, use a lazy initial state that is safe for hydration instead: keep `useState("")` and read in the effect through a microtask is not better; the accepted alternative is `useSyncExternalStore`-free: read in a `ref` on first focus is worse. Prefer the effect with the rule's documented escape for "sync from an external system on mount", and say in the report what the rule asked. The suggestions effect then runs for the handed subject as for a typed one (it has 2+ characters), which is wanted.

- [ ] **Step 8: Run every check, then look at it**

Run: `npx vitest run && npx tsc --noEmit && npx eslint src e2e tests && npm run test:db`
Expected: all pass.

With the dev server on 3010 (`AI_PROVIDER=fake`): switch the chatbot on in `/admin/settings`. On `/th`: the round button is bottom right; it opens the panel; a question worded like a published article's title gets a `[fake] …` answer with a source link, and 👍 stays pressed after closing and reopening the panel; `zzzz qqqq` gets "ไม่พบข้อมูลเรื่องนี้ในบทความ" and the button to the ask form, whose subject field then holds `zzzz qqqq`; go to another page and open the panel: the conversation is there; `/th/chat` shows the same conversation and has no round button; `/th/login` has no round button. At 375px width the panel covers the screen and the close button works. In dark mode the bubbles are readable. Then switch the chatbot **off**: the button is gone and `/th/chat` is the 404 page. Leave it off.

- [ ] **Step 9: Commit**

```bash
git add src/features/chat src/app/\[locale\]/layout.tsx src/app/\[locale\]/chat src/features/questions/components/portal/ask-form.tsx
git commit -m "feat(3B): the chatbot in the Portal: a floating button with its panel, the page /chat, and the hand-over to the ask form

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: A signed-in person's conversations

**Files:**
- Create: `src/features/chat/components/my-conversations.tsx`, `src/app/[locale]/chat/[id]/page.tsx`
- Modify: `src/app/[locale]/chat/page.tsx`, `src/features/chat/index.ts`, `src/features/auth/components/account-panel.tsx`, `src/app/[locale]/account/page.tsx`
- Test: `src/features/chat/components/my-conversations.test.tsx`

**Interfaces:**
- Consumes: `listMyConversations(userId, page)`, `getConversation(id, { userId, token })`, `pageInput` from `@/features/chat/server`; `deleteConversation` (Task 1); `clearStoredChat`, `readStoredChat` (Task 1); `getCurrentUser` from `@/features/auth/server`.
- Produces: `MyConversations(props: { page: MyConversationPage })` from `@/features/chat`; `AccountPanel` takes a new prop `chat: boolean`.

- [ ] **Step 1: Write the failing test**

Create `src/features/chat/components/my-conversations.test.tsx`:

```tsx
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));

import { I18nProvider } from "@/shared/lib/i18n/client";
import { MyConversations } from "./my-conversations";

const item = (n: number, title = `คำถามที่ ${n}`) => ({ id: `0b0f6f0e-0000-4000-8000-00000000000${n}`, title, turns: n, locale: "th" as const, lastMessageAt: "2026-12-10T03:00:00.000Z" });
const render = (items: ReturnType<typeof item>[], total = items.length, page = 1, locale: "th" | "en" = "th") =>
  renderToStaticMarkup(
    <I18nProvider locale={locale}>
      <MyConversations page={{ items, total, page, pageSize: 20 }} />
    </I18nProvider>,
  );

describe("the list of My conversations (spec 3 §8)", () => {
  it("links each conversation by its first question, with its number of questions and a delete button named after it", () => {
    const html = render([item(1), item(2)]);
    expect(html).toContain(`href="/th/chat/${item(1).id}"`);
    expect(html).toContain("คำถามที่ 2");
    expect(html).toContain("2 คำถาม");
    expect(html).toContain('aria-label="ลบบทสนทนา: คำถามที่ 1"');
  });

  it("shows a first question as text: markup in it is escaped", () => {
    expect(render([item(1, "<b>หนา</b>")])).toContain("&lt;b&gt;หนา&lt;/b&gt;");
  });

  it("says so when there is none, and has no pager for one page", () => {
    const html = render([]);
    expect(html).toContain("ยังไม่มีบทสนทนา");
    expect(html).not.toContain("<nav");
  });

  it("pages by links: no previous on the first page, no next on the last", () => {
    const first = render([item(1)], 41, 1);
    expect(first).toContain('href="/th/chat?page=2"');
    expect(first).toContain("หน้า 1 จาก 3");
    expect(first).not.toContain("ก่อนหน้า");
    const last = render([item(1)], 41, 3);
    expect(last).toContain('href="/th/chat?page=2"');
    expect(last).not.toContain("ถัดไป");
    expect(render([item(1)], 41, 2)).toContain('href="/th/chat"');
  });
});
```

Run: `npx vitest run src/features/chat/components/my-conversations.test.tsx`
Expected: FAIL (module not found).

- [ ] **Step 2: The list**

Create `src/features/chat/components/my-conversations.tsx`:

```tsx
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { FOCUS_RING } from "@/shared/components/ui";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { deleteConversation } from "../_internal/client/api";
import { clearStoredChat, readStoredChat } from "../_internal/client/session";
import type { MyConversationPage } from "../_internal/types";

/** The signed-in account's conversations with the chatbot (spec 3 §8): newest first, each reopened or deleted. */
export function MyConversations({ page }: { page: MyConversationPage }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  /** the row asking "delete for good?" */
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const date = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });
  const totalPages = Math.max(1, Math.ceil(page.total / page.pageSize));
  const pageHref = (to: number) => (to > 1 ? `/${locale}/chat?page=${to}` : `/${locale}/chat`);

  const remove = async (id: string) => {
    setBusy(true);
    setFailed(false);
    const outcome = await deleteConversation(id);
    setBusy(false);
    // Already gone is as good as deleted.
    if (!outcome.ok && outcome.code !== "NOT_FOUND") {
      setFailed(true);
      return;
    }
    if (readStoredChat()?.id === id) clearStoredChat();
    setAsking(null);
    router.refresh();
  };

  return (
    <section aria-labelledby="my-conversations-title" className="flex flex-col gap-3" data-testid="my-conversations">
      <div>
        <h2 id="my-conversations-title" className="text-section font-bold text-ink">
          {t("chat.mine.title")}
        </h2>
        <p className="text-note text-ink-muted">{t("chat.mine.sub")}</p>
      </div>
      {page.items.length === 0 ? (
        <p className="text-body text-ink-2">{t("chat.mine.empty")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line rounded-[12px] border border-line bg-surface">
          {page.items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Link href={`/${locale}/chat/${item.id}`} lang={item.locale} className={`font-semibold text-brand-ink [overflow-wrap:anywhere] hover:underline ${FOCUS_RING}`}>
                  {item.title}
                </Link>
                <span className="text-note text-ink-muted">
                  {t("chat.mine.turns", { count: item.turns })} · {date.format(new Date(item.lastMessageAt))}
                </span>
              </div>
              {asking === item.id ? (
                <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("chat.mine.delete.ask")}>
                  <span className="text-body font-semibold text-[var(--tone-red-ink)]">{t("chat.mine.delete.ask")}</span>
                  <button type="button" className={`btn-sm btn-danger ${FOCUS_RING}`} disabled={busy} onClick={() => void remove(item.id)}>
                    {t("chat.mine.delete.confirm")}
                  </button>
                  <button type="button" className={`btn-sm ${FOCUS_RING}`} disabled={busy} onClick={() => setAsking(null)}>
                    {t("chat.mine.delete.cancel")}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className={`inline-flex size-9 items-center justify-center rounded-[10px] text-ink-2 hover:bg-soft ${FOCUS_RING}`}
                  aria-label={t("chat.mine.delete.of", { title: item.title })}
                  onClick={() => {
                    setFailed(false);
                    setAsking(item.id);
                  }}
                >
                  <Trash2 aria-hidden className="size-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p role="alert" className="text-body font-semibold text-[var(--tone-red-ink)]">
        {failed ? t("chat.mine.delete.failed") : ""}
      </p>
      {totalPages > 1 ? (
        <nav className="pager" aria-label={t("chat.mine.pager.label")}>
          {page.page > 1 ? (
            <Link href={pageHref(page.page - 1)} className={`btn-sm ${FOCUS_RING}`}>
              {t("chat.mine.pager.prev")}
            </Link>
          ) : null}
          <span className="at">{t("chat.mine.pager.at", { page: page.page, total: totalPages })}</span>
          {page.page < totalPages ? (
            <Link href={pageHref(page.page + 1)} className={`btn-sm ${FOCUS_RING}`}>
              {t("chat.mine.pager.next")}
            </Link>
          ) : null}
        </nav>
      ) : null}
    </section>
  );
}
```

Use the danger button classes the project already has for a destructive confirm (see how `account-panel.tsx` styles "ลบบัญชี"): `btn-danger` exists in Liyon; if its contrast test list (`src/shared/styles/contrast.test.ts`) does not cover it, use the account panel's classes instead. `src/features/chat/index.ts`: add `export { MyConversations } from "./components/my-conversations";`.

- [ ] **Step 3: The pages**

`src/app/[locale]/chat/page.tsx`: take `searchParams`, read the session, and show the list under the thread for a signed-in person.

```tsx
import { MyConversations, ChatThread } from "@/features/chat";
import { getCurrentUser } from "@/features/auth/server";
import { listMyConversations } from "@/features/chat/server";
import { redirect } from "next/navigation";
import { z } from "zod";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const pageParam = z.coerce.number().int().min(1).max(10_000).catch(1);

// in ChatPage, after the chatEnabled check:
  const user = await getCurrentUser();
  const raw = (await searchParams).page;
  const page = pageParam.parse(Array.isArray(raw) ? raw[0] : raw);
  const mine = user ? await listMyConversations(user.id, page) : null;
  // A page beyond the last (the last row of a page was deleted): go to the last page that exists.
  if (mine && mine.items.length === 0 && mine.total > 0) {
    const last = Math.ceil(mine.total / mine.pageSize);
    redirect(last > 1 ? `/${locale}/chat?page=${last}` : `/${locale}/chat`);
  }

// in the JSX, after the thread's <div>:
        {mine ? (
          <div className="mt-10 max-w-[800px]">
            <MyConversations page={mine} />
          </div>
        ) : null}
```

Create `src/app/[locale]/chat/[id]/page.tsx`:

```tsx
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getCurrentUser } from "@/features/auth/server";
import { ChatThread } from "@/features/chat";
import { getConversation } from "@/features/chat/server";
import { getChatSettings, getQuestionSettings, getSettings, siteNameOf } from "@/features/settings/server";
import { PortalFooter } from "@/shared/components/portal-footer";
import { PortalHeader } from "@/shared/components/portal-header";
import { isLocale } from "@/shared/lib/i18n/config";
import { makeT, translate } from "@/shared/lib/i18n/translate";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: `${translate(locale, "chat.page.title")} | ${siteNameOf(await getSettings(), locale)}`, robots: { index: false, follow: false } };
}

/**
 * /[locale]/chat/<id> (spec 3 §8, plan 3B decision 3): one of the signed-in account's conversations, to read and to
 * continue. Someone else's, a missing one and a malformed id are the same 404; 404 too while the chatbot is off.
 */
export default async function ConversationPage({ params }: Props) {
  const { locale, id } = await params;
  if (!isLocale(locale)) notFound();
  const [{ chatEnabled }, { questionMode }, settings] = await Promise.all([getChatSettings(), getQuestionSettings(), getSettings()]);
  if (!chatEnabled) notFound();
  const user = await getCurrentUser();
  if (!user) redirect(`/${locale}/login?callbackURL=${encodeURIComponent(`/${locale}/chat/${id}`)}`);
  const view = await getConversation(id, { userId: user.id, token: null });
  if (!view) notFound();
  const t = makeT(locale);

  return (
    <>
      <PortalHeader locale={locale} />
      <main className="page pb-16">
        <div className="page-head">
          <Link href={`/${locale}/chat`} className="back">
            <ArrowLeft aria-hidden />
            {t("chat.mine.back")}
          </Link>
          <div className="head-row">
            <h1 className="[overflow-wrap:anywhere]">{view.turns[0]?.question ?? t("chat.page.title")}</h1>
          </div>
        </div>
        <div className="mt-6 max-w-[800px]">
          <ChatThread key={view.id} askAllowed={questionMode !== "CLOSED"} variant="page" initial={view} />
        </div>
      </main>
      <PortalFooter locale={locale} contactEmail={settings.contactEmail} />
    </>
  );
}
```

The `callbackURL` carries a conversation id, never a message. Check how the login page validates `callbackURL` (it must accept a path under `/th/chat/`).

- [ ] **Step 4: The account card**

`src/features/auth/components/account-panel.tsx`: add the prop `chat: boolean` to `AccountPanel` and, after the "คำถามของฉัน" section, the same section shape:

```tsx
      {chat ? (
        <section aria-labelledby="account-chat-title" className="flex flex-col gap-2 rounded-[12px] bg-soft px-4 py-4">
          <h2 id="account-chat-title" className="text-body font-bold text-ink">
            {t("account.chat.title")}
          </h2>
          <p className="text-body text-ink-2">{t("account.chat.body")}</p>
          <Link href={`/${locale}/chat`} data-testid="account-chat" className={`${BUTTON} self-start bg-surface text-brand-ink`}>
            {t("account.chat.open")}
          </Link>
        </section>
      ) : null}
```

`src/app/[locale]/account/page.tsx`: `const { chatEnabled } = await getChatSettings();` (from `@/features/settings/server`) and pass `chat={chatEnabled}`. The auth feature imports nothing of chat: the page passes a boolean. Update every other place that renders `AccountPanel` (tests included).

- [ ] **Step 5: Run every check, then look at it**

Run: `npx vitest run && npx tsc --noEmit && npx eslint src e2e tests && npm run test:db`
Expected: all pass.

In the dev server, chatbot on, signed in: `/th/account` has the card; `/th/chat` shows the thread and, after a question, the conversation in "บทสนทนาของฉัน" named by its first question; its link opens `/th/chat/<id>` with the turns and a box to continue; back on the list, the bin asks once and deletes; the floating panel then starts empty. Signed out, `/th/chat/<that id>` goes to the login page. Switch the chatbot **off** again.

- [ ] **Step 6: Commit**

```bash
git add src/features/chat src/app/\[locale\]/chat src/features/auth/components/account-panel.tsx src/app/\[locale\]/account/page.tsx
git commit -m "feat(3B): a signed-in person sees, reopens and deletes their conversations with the chatbot

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: In a browser, end to end

**Files:**
- Create: `e2e/chat.spec.ts`
- Modify: `e2e/global-setup.ts` (warm-up paths, chat counters), `e2e/questions-helpers.ts` (the counter clean-up takes a pattern)

**Interfaces:**
- Consumes: `signInAsAdmin`, `adminApi`, `E2E_ADMIN` from `./staff`; `E2E_ENV` from `../playwright.config`; the fake AI provider (`AI_PROVIDER=fake`): a JSON call answers `[fake] <the question>` citing passage 1, a question containing `[[no-answer]]` answers "cannot answer", and a question that matches no indexed article finds no passage.
- Produces: nothing for later tasks.

- [ ] **Step 1: The helpers**

`e2e/questions-helpers.ts`: give the clean-up a pattern, keeping its guard and its default:

```ts
export async function clearLimits(pattern: string, redisUrl = E2E_ENV.REDIS_URL): Promise<void> { /* the body of clearQuestionLimits, with MATCH `rl:${pattern}` */ }
export const clearQuestionLimits = (redisUrl = E2E_ENV.REDIS_URL) => clearLimits("ask-*", redisUrl);
/** The chatbot's hourly counters (`chat:ip:…`, `chat:user:…`, `chat:no-trusted-ip`), in the E2E Redis database only. */
export const clearChatLimits = (redisUrl = E2E_ENV.REDIS_URL) => clearLimits("chat:*", redisUrl);
```

`e2e/global-setup.ts`: call `await clearChatLimits(E2E_ENV.REDIS_URL);` next to `clearQuestionLimits`, and add to `WARM_UP_PATHS`: `"/th/chat"`, `"/th/chat/00000000-0000-0000-0000-000000000000"`, `"/api/v1/public/chat/status"`, `"/api/v1/public/chat/messages"`, `"/api/v1/account/chat/conversations"`.

- [ ] **Step 2: The spec**

Create `e2e/chat.spec.ts`:

```ts
import { expect, test, type Browser, type Page } from "@playwright/test";
import { adminApi, signInAsAdmin } from "./staff";

const CHAT_SETTINGS = "/api/v1/admin/settings/chat";
type Saved = { id: string; th: { slug: string } };

/** Switches the chatbot on or off through the admin API, in a browser context of its own. */
async function setChat(browser: Browser, chatEnabled: boolean): Promise<void> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signInAsAdmin(page, "/admin/settings");
  await adminApi(page, "put", CHAT_SETTINGS, { chatEnabled, chatDailyLimit: 2000 });
  await context.close();
}

/** Publishes one Thai article and waits until the worker has indexed it. */
async function publishIndexed(admin: Page, stamp: number): Promise<Saved> {
  const category = await adminApi<{ id: string }>(admin, "post", "/api/v1/admin/categories", { slug: `e2e-chat-${stamp}`, th: { name: `หมวดแชต ${stamp}` } });
  const article = await adminApi<Saved>(admin, "post", "/api/v1/admin/articles", {
    categoryId: category.id,
    th: { title: `ลงทะเบียนเรียน ${stamp}`, content: `<p>ขั้นตอนการลงทะเบียนเรียนออนไลน์ รหัส ${stamp}</p>`, status: "PUBLISHED" },
  });
  await admin.goto(`/admin/articles?categoryId=${category.id}`);
  await expect
    .poll(
      async () => {
        await admin.reload();
        return admin.getByTestId(`index-${article.id}-th`).textContent();
      },
      { timeout: 30_000 },
    )
    .toContain("พร้อมค้นหา");
  return article;
}

const ask = async (page: Page, text: string) => {
  const box = page.getByTestId("chat-input");
  await box.fill(text);
  await box.press("Enter");
};

test.describe.serial("the chatbot in the Portal", () => {
  test.afterAll(async ({ browser }) => {
    await setChat(browser, false);
  });

  test("while it is off there is no button and no page", async ({ browser, page }) => {
    await setChat(browser, false);
    await page.goto("/th");
    await expect(page.getByTestId("chat-launcher")).toHaveCount(0);
    const response = await page.goto("/th/chat");
    expect(response?.status()).toBe(404);
  });

  test("a visitor asks from the floating panel, marks the answer, keeps the conversation across pages and hands a question to staff", async ({ page, browser }) => {
    test.setTimeout(150_000);
    const stamp = Date.now();
    const admin = await (await browser.newContext()).newPage();
    await signInAsAdmin(admin);
    const article = await publishIndexed(admin, stamp);
    await setChat(browser, true);

    await page.goto("/th");
    await page.getByTestId("chat-launcher").click();
    const panel = page.getByTestId("chat-panel");
    await expect(panel).toContainText("คำตอบอาจผิดได้");

    await ask(page, `ลงทะเบียนเรียน ${stamp}`);
    const answer = panel.getByTestId("chat-answer").first();
    await expect(answer).toContainText("[fake]", { timeout: 30_000 });
    await expect(answer.getByRole("link", { name: `ลงทะเบียนเรียน ${stamp}` })).toHaveAttribute("href", `/th/a/${encodeURIComponent(article.th.slug)}`);
    await answer.getByRole("button", { name: "มีประโยชน์", exact: true }).click();
    await expect(answer.getByRole("button", { name: "มีประโยชน์", exact: true })).toHaveAttribute("aria-pressed", "true");

    // Another page of the Portal: the conversation and the mark come back from the server.
    await answer.getByRole("link", { name: `ลงทะเบียนเรียน ${stamp}` }).click();
    await expect(page).toHaveURL(new RegExp(`/th/a/${encodeURIComponent(article.th.slug)}$`));
    await expect(page.getByTestId("chat-panel")).toHaveCount(0);
    await page.getByTestId("chat-launcher").click();
    await expect(page.getByTestId("chat-answer").first()).toContainText("[fake]");
    await expect(page.getByTestId("chat-answer").first().getByRole("button", { name: "มีประโยชน์", exact: true })).toHaveAttribute("aria-pressed", "true");

    // Nothing in the articles: the ask form opens with the person's own words as its subject, and no text in the URL.
    await ask(page, `zzzz qqqq ${stamp}`);
    const none = page.getByTestId("chat-no-answer");
    await expect(none).toContainText("ไม่พบข้อมูลเรื่องนี้ในบทความ", { timeout: 30_000 });
    await none.getByRole("link", { name: "ส่งคำถามถึงเจ้าหน้าที่" }).click();
    await expect(page).toHaveURL(/\/th\/ask$/);
    await expect(page.getByLabel(/หัวข้อ/).first()).toHaveValue(`zzzz qqqq ${stamp}`);

    // The full page shows the same conversation and has no floating button; nor has the sign-in page.
    await page.goto("/th/chat");
    await expect(page.getByTestId("chat-launcher")).toHaveCount(0);
    await expect(page.getByTestId("chat-answer").first()).toContainText("[fake]");
    await expect(page.getByTestId("my-conversations")).toHaveCount(0);
    await page.goto("/th/login");
    await expect(page.getByTestId("chat-launcher")).toHaveCount(0);
    await admin.context().close();
  });

  test("a signed-in person finds the conversation in their list, reopens it and deletes it", async ({ page, browser }) => {
    test.setTimeout(150_000);
    const stamp = Date.now();
    await setChat(browser, true);
    await signInAsAdmin(page);
    await publishIndexed(page, stamp);

    await page.goto("/th/account");
    await page.getByTestId("account-chat").click();
    await expect(page).toHaveURL(/\/th\/chat$/);
    await ask(page, `ลงทะเบียนเรียน ${stamp}`);
    await expect(page.getByTestId("chat-answer").first()).toContainText("[fake]", { timeout: 30_000 });

    await page.reload();
    const list = page.getByTestId("my-conversations");
    const row = list.getByRole("link", { name: `ลงทะเบียนเรียน ${stamp}` });
    await expect(row).toBeVisible();
    await row.click();
    await expect(page).toHaveURL(/\/th\/chat\/[0-9a-f-]{36}$/);
    const conversationUrl = page.url();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`ลงทะเบียนเรียน ${stamp}`);
    await expect(page.getByTestId("chat-answer").first()).toContainText("[fake]");

    await page.goto("/th/chat");
    await list.getByRole("button", { name: `ลบบทสนทนา: ลงทะเบียนเรียน ${stamp}` }).click();
    await list.getByRole("button", { name: "ลบ", exact: true }).click();
    await expect(list.getByRole("link", { name: `ลงทะเบียนเรียน ${stamp}` })).toHaveCount(0);
    expect((await page.goto(conversationUrl))?.status()).toBe(404);

    // Someone who is not signed in is sent to sign in, and never sees the conversation.
    const visitor = await (await browser.newContext()).newPage();
    await visitor.goto(conversationUrl);
    await expect(visitor).toHaveURL(/\/th\/login\?callbackURL=/);
    await visitor.context().close();
  });
});
```

Notes: the subject field's label in the ask form is read from `ask-form.tsx` (use its real accessible name instead of `/หัวข้อ/` if that differs). The admin account's earlier conversations of other runs may be in the list: every assertion is scoped by `stamp`. If the fake's embedding does not place `ลงทะเบียนเรียน <stamp>` above the 0.35 threshold of its own article, word the question exactly as the article's title (it is) and report what happened; do not lower the threshold.

- [ ] **Step 3: Run it**

Never with `npm run test:db` running. From the worktree:

```bash
rm -rf .next-e2e
caffeinate -dims npx playwright test e2e/chat.spec.ts > /tmp/ufaq-e2e-chat.log 2>&1; tail -40 /tmp/ufaq-e2e-chat.log
```

Expected: 3 passed. Then the whole suite once:

```bash
rm -rf .next-e2e
caffeinate -dims npx playwright test > /tmp/ufaq-e2e-all.log 2>&1; tail -40 /tmp/ufaq-e2e-all.log
```

Expected: every spec passes (the chatbot is off again after `chat.spec.ts`, so the other specs see no floating button).

- [ ] **Step 4: Commit**

```bash
git add e2e
git commit -m "test(3B): the chatbot in a browser: the floating panel, the hand-over to staff, a signed-in person's conversations

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Spec coverage (§8)

| Spec | Task |
|---|---|
| Floating button on every `/[locale]` page except `/login` and `/chat`; full screen under 640px; not when off | 2 (launcher, layout), 4 |
| Full page `/chat`; signed-in list (first question, 20 a page), reopen at `/chat/<id>`, delete after a confirmation; account card; 404 when off | 2, 3, 4 |
| `conversationId` and token in `sessionStorage`; loaded from the server on a new page; panel and page agree | 1 (session), 2 (hook), 4 |
| Notice with the policy link; plain-text answers; sources as links; 👍/👎 that toggle; box closed while waiting; counter near 500 | 2 |
| The six states of the table | 1 (reducer), 2 (view) |
| Hand-over to the ask form, unless questions are closed; nothing in the URL | 1 (`ask-handoff`), 2, 4 (decision 1: the person's own question) |
| Every string in Thai and English | 1 |
