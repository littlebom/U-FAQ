import { describe, expect, it } from "vitest";
import type { TurnView } from "../types";
import { canRetry, chatReducer, givesBack, initialChatState, type ChatState } from "./state";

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
    expect(initialChatState).toEqual({ phase: "loading", conversationId: null, locale: null, token: null, turns: [], pending: null, lastMessage: null, problem: null, full: false, requestId: null });
  });

  it("takes a loaded conversation, or none", () => {
    const loaded = chatReducer(initialChatState, { type: "loaded", view: { id: ID, locale: "th", turns: [turn("1")], full: false }, token: "tok" });
    expect(loaded).toMatchObject({ phase: "ready", conversationId: ID, locale: "th", token: "tok", turns: [turn("1")], full: false });
    expect(chatReducer(initialChatState, { type: "loaded", view: null, token: null })).toEqual(ready);
  });

  it("shows the message while it is being answered and adds the turn when it is", () => {
    const sending = chatReducer(ready, { type: "send", message: "ลงทะเบียนอย่างไร", requestId: 1 });
    expect(sending).toMatchObject({ phase: "sending", pending: "ลงทะเบียนอย่างไร", lastMessage: "ลงทะเบียนอย่างไร", problem: null, requestId: 1 });
    const sent = chatReducer(sending, { type: "sent", requestId: 1, result: { conversationId: ID, token: "tok", turn: turn("1") } });
    expect(sent).toMatchObject({ phase: "ready", conversationId: ID, token: "tok", pending: null, turns: [turn("1")], requestId: null });
  });

  it("keeps the token it has when a later answer carries none", () => {
    const first = chatReducer(chatReducer(ready, { type: "send", message: "a", requestId: 1 }), { type: "sent", requestId: 1, result: { conversationId: ID, token: "tok", turn: turn("1") } });
    const second = chatReducer(chatReducer(first, { type: "send", message: "b", requestId: 1 }), { type: "sent", requestId: 1, result: { conversationId: ID, turn: turn("2") } });
    expect(second.token).toBe("tok");
    expect(second.turns.map((t) => t.id)).toEqual(["1", "2"]);
  });

  it("is full at 20 turns that are not errors", () => {
    const nineteen = { ...ready, conversationId: ID, turns: [...Array.from({ length: 19 }, (_, i) => turn(String(i))), turn("e", "ERROR")] };
    const sent = chatReducer(chatReducer(nineteen, { type: "send", message: "x", requestId: 1 }), { type: "sent", requestId: 1, result: { conversationId: ID, turn: turn("20", "NO_ANSWER") } });
    expect(sent.full).toBe(true);
    expect(chatReducer(chatReducer(nineteen, { type: "send", message: "x", requestId: 1 }), { type: "sent", requestId: 1, result: { conversationId: ID, turn: turn("20", "ERROR") } }).full).toBe(false);
  });

  it("turns a refusal into what the screen says", () => {
    const sending = chatReducer({ ...ready, conversationId: ID, token: "tok", turns: [turn("1")] }, { type: "send", message: "x", requestId: 1 });
    const refused = (code: string, retryAfterSec?: number) => chatReducer(sending, { type: "refused", requestId: 1, code, retryAfterSec });
    expect(refused("RATE_LIMITED", 120)).toMatchObject({ phase: "ready", pending: null, problem: { kind: "limited", retryAfterSec: 120 } });
    expect(refused("RATE_LIMITED").problem).toEqual({ kind: "limited", retryAfterSec: 60 });
    expect(refused("CHAT_BUDGET_REACHED").problem).toEqual({ kind: "budget" });
    expect(refused("LIMIT_UNAVAILABLE").problem).toEqual({ kind: "unavailable" });
    expect(refused("CHAT_DISABLED").problem).toEqual({ kind: "disabled" });
    expect(refused("NETWORK").problem).toEqual({ kind: "failed" });
    expect(refused("VALIDATION_ERROR").problem).toEqual({ kind: "invalid" });
    expect(canRetry(refused("VALIDATION_ERROR"))).toBe(false);
    expect(refused("CONVERSATION_FULL")).toMatchObject({ full: true, problem: null, turns: [turn("1")] });
  });

  it("forgets a conversation the server no longer knows, and lets the message be sent again", () => {
    const sending = chatReducer({ ...ready, conversationId: ID, token: "tok", turns: [turn("1")] }, { type: "send", message: "x", requestId: 1 });
    const gone = chatReducer(sending, { type: "refused", requestId: 1, code: "NOT_FOUND" });
    expect(gone).toMatchObject({ phase: "ready", conversationId: null, token: null, turns: [], problem: { kind: "failed" }, lastMessage: "x" });
    expect(canRetry(gone)).toBe(true);
  });

  it("offers a retry after a failure and after an ERROR turn, and at no other time", () => {
    expect(canRetry(ready)).toBe(false);
    const sending = chatReducer(ready, { type: "send", message: "x", requestId: 1 });
    expect(canRetry(sending)).toBe(false);
    expect(canRetry(chatReducer(sending, { type: "refused", requestId: 1, code: "NETWORK" }))).toBe(true);
    expect(canRetry(chatReducer(sending, { type: "refused", requestId: 1, code: "RATE_LIMITED" }))).toBe(false);
    expect(canRetry(chatReducer(sending, { type: "sent", requestId: 1, result: { conversationId: ID, turn: turn("1", "ERROR") } }))).toBe(true);
    expect(canRetry(chatReducer(sending, { type: "sent", requestId: 1, result: { conversationId: ID, turn: turn("1") } }))).toBe(false);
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

  it("ignores the result of a request made before starting over", () => {
    const sending = chatReducer({ ...ready, conversationId: ID, token: "tok", turns: [turn("1")] }, { type: "send", message: "x", requestId: 1 });
    const fresh = chatReducer(sending, { type: "reset" });
    expect(chatReducer(fresh, { type: "sent", requestId: 1, result: { conversationId: ID, turn: turn("2") } })).toEqual(ready);
    for (const code of ["NETWORK", "RATE_LIMITED", "CONVERSATION_FULL", "NOT_FOUND"]) {
      const late = chatReducer(fresh, { type: "refused", requestId: 1, code });
      expect(late, code).toEqual(ready);
      expect(canRetry(late), code).toBe(false);
    }
  });

  it("ignores a late result also when a new message is already on its way", () => {
    const first = chatReducer({ ...ready, conversationId: ID, token: "tok", turns: [turn("1")] }, { type: "send", message: "old", requestId: 1 });
    const second = chatReducer(chatReducer(first, { type: "reset" }), { type: "send", message: "new", requestId: 2 });
    const late = chatReducer(second, { type: "sent", requestId: 1, result: { conversationId: ID, turn: turn("2") } });
    expect(late).toEqual(second);
    expect(chatReducer(late, { type: "refused", requestId: 1, code: "NOT_FOUND" })).toEqual(second);
    const other = "0b0f6f0e-0000-4000-8000-000000000002";
    const sent = chatReducer(late, { type: "sent", requestId: 2, result: { conversationId: other, token: "tok2", turn: turn("9") } });
    expect(sent).toMatchObject({ phase: "ready", conversationId: other, token: "tok2", turns: [turn("9")], pending: null, lastMessage: "new", requestId: null });
  });

  it("takes one message at a time", () => {
    const sending = chatReducer(ready, { type: "send", message: "a", requestId: 1 });
    expect(chatReducer(sending, { type: "send", message: "b", requestId: 2 })).toBe(sending);
    expect(chatReducer(initialChatState, { type: "send", message: "a", requestId: 1 })).toBe(initialChatState);
  });

  it("takes a loaded conversation only while loading", () => {
    const sending = chatReducer(ready, { type: "send", message: "a", requestId: 1 });
    expect(chatReducer(sending, { type: "loaded", view: { id: ID, locale: "th", turns: [turn("1")], full: false }, token: "tok" })).toBe(sending);
    expect(chatReducer(ready, { type: "loaded", view: null, token: null })).toBe(ready);
  });

  it("knows the language of the conversation: the loaded one's, else the page's for a new one", () => {
    const loaded = chatReducer(initialChatState, { type: "loaded", view: { id: ID, locale: "th", turns: [], full: false }, token: null });
    const sending = chatReducer(loaded, { type: "send", message: "x", requestId: 1 });
    expect(chatReducer(sending, { type: "sent", requestId: 1, result: { conversationId: ID, turn: turn("1") }, locale: "en" }).locale).toBe("th");
    const fresh = chatReducer(ready, { type: "send", message: "x", requestId: 1 });
    expect(chatReducer(fresh, { type: "sent", requestId: 1, result: { conversationId: ID, turn: turn("1") }, locale: "en" }).locale).toBe("en");
    expect(chatReducer(loaded, { type: "reset" }).locale).toBeNull();
  });
});

describe("a refused message goes back into the box (F6)", () => {
  it("when the refusal offers no retry and the box stays open", () => {
    expect(givesBack({ kind: "limited", retryAfterSec: 60 })).toBe(true);
    expect(givesBack({ kind: "unavailable" })).toBe(true);
    expect(givesBack({ kind: "invalid" })).toBe(true);
  });

  it("not when it can be retried, nor when the box closes", () => {
    expect(givesBack({ kind: "failed" })).toBe(false);
    expect(givesBack({ kind: "budget" })).toBe(false);
    expect(givesBack({ kind: "disabled" })).toBe(false);
    expect(givesBack(null)).toBe(false);
  });
});
