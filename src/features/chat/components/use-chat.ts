"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import { useLocale } from "@/shared/lib/i18n/client";
import { fetchConversation, postMessage, putFeedback } from "../_internal/client/api";
import { afterLoad, revertsMark } from "../_internal/client/rules";
import { CHAT_DELETED_EVENT, clearStoredChat, readStoredChat, writeStoredChat } from "../_internal/client/session";
import { canRetry, chatReducer, givesBack, initialChatState, problemOf, type ChatState } from "../_internal/client/state";
import type { ChatFeedback, ConversationView } from "../_internal/types";

export interface Chat {
  state: ChatState;
  /** `giveBack` gets the message back after a refusal that offers no retry (see givesBack), for the box. */
  send(message: string, giveBack?: (message: string) => void): void;
  retry(): void;
  mark(turnId: string, feedback: ChatFeedback | null): void;
  startOver(): void;
}

/**
 * The tab's conversation with the chatbot (spec 3 §8). Without `initial` it finds the conversation of the tab in
 * sessionStorage and loads it from the server; with `initial` (a signed-in person's conversation, rendered by the
 * server) it takes that one and makes it the tab's. The panel and the full page both use this, so they agree.
 * `onTurn` runs after each answer the server gave a turn for (the chat page refreshes its list of conversations).
 * `onLeave`, when given, replaces starting over in place: "start a new conversation" (`"new"`) and a conversation the
 * server no longer knows (`"gone"`) hand over to it (the page of one conversation goes to the chat page).
 */
export function useChat(initial?: ConversationView, onTurn?: () => void, onLeave?: (why: "new" | "gone") => void): Chat {
  const locale = useLocale();
  const [state, dispatch] = useReducer(chatReducer, initialChatState);
  // The latest state for callbacks that must not be re-created on every change.
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  }, [state]);
  // The last request id given out, and the one whose result is still wanted (null: none). "Start over" forgets the
  // one in flight, so its result touches neither the screen nor the tab's storage.
  const lastRequestId = useRef(0);
  const inFlight = useRef<number | null>(null);
  const turnDone = useRef(onTurn);
  const leave = useRef(onLeave);
  useEffect(() => {
    turnDone.current = onTurn;
    leave.current = onLeave;
  }, [onTurn, onLeave]);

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
      // Not found (signed in or out since, deleted, expired): forget it. Any other failure keeps it for the next message.
      const next = afterLoad(stored, outcome, locale);
      if (next.clear) clearStoredChat();
      dispatch({ type: "loaded", view: next.view, token: next.token });
    });
    return () => {
      cancelled = true;
    };
    // `initial` is a server-rendered value of this page: one load per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = useCallback(
    (message: string, giveBack?: (message: string) => void) => {
      const text = message.trim();
      const now = latest.current;
      // One request at a time: `inFlight` also covers a second press before the screen has re-rendered.
      if (text === "" || now.phase !== "ready" || now.full || inFlight.current !== null) return;
      const requestId = ++lastRequestId.current;
      inFlight.current = requestId;
      dispatch({ type: "send", message: text, requestId });
      void postMessage({ ...(now.conversationId ? { conversationId: now.conversationId } : {}), locale, message: text }, now.token).then((outcome) => {
        const current = inFlight.current === requestId;
        if (current) {
          inFlight.current = null;
          if (outcome.ok) writeStoredChat({ id: outcome.data.conversationId, token: outcome.data.token ?? now.token });
          else if (outcome.code === "NOT_FOUND") {
            clearStoredChat();
            // This page shows one conversation, which is gone: the page that starts a new one takes over.
            if (leave.current) return leave.current("gone");
          }
        }
        // The reducer ignores a result that is not the one in flight.
        if (outcome.ok) {
          dispatch({ type: "sent", requestId, result: outcome.data, locale });
          if (current) turnDone.current?.();
          return;
        }
        dispatch({ type: "refused", requestId, code: outcome.code, retryAfterSec: outcome.retryAfterSec });
        // NOT_FOUND and CONVERSATION_FULL are not problems of their own (see chatReducer): problemOf counts them "failed".
        if (current && giveBack && givesBack(problemOf(outcome.code, outcome.retryAfterSec))) giveBack(text);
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
      if (outcome.ok) return;
      // The mark did not reach the server: show what the server has, unless a newer choice has replaced it since.
      const now = latest.current.turns.find((turn) => turn.id === turnId)?.feedback ?? null;
      if (revertsMark(now, feedback)) dispatch({ type: "feedback", turnId, feedback: before });
    });
  }, []);

  const startOver = useCallback(() => {
    inFlight.current = null;
    clearStoredChat();
    if (leave.current) leave.current("new");
    else dispatch({ type: "reset" });
  }, []);

  // The conversation shown here was deleted (the list of My conversations): start over. The stored one is already
  // forgotten; a request still on its way is forgotten too.
  useEffect(() => {
    const onDeleted = (event: Event) => {
      const id = (event as CustomEvent<{ id?: unknown }>).detail?.id;
      if (typeof id !== "string" || id !== latest.current.conversationId) return;
      inFlight.current = null;
      dispatch({ type: "reset" });
    };
    window.addEventListener(CHAT_DELETED_EVENT, onDeleted);
    return () => window.removeEventListener(CHAT_DELETED_EVENT, onDeleted);
  }, []);

  return { state, send, retry, mark, startOver };
}
