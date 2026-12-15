"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { SendHorizontal, ThumbsDown, ThumbsUp } from "lucide-react";
import { BTN_PRIMARY, BTN_SECONDARY, FOCUS_RING } from "@/shared/components/ui";
import { putAskTitle } from "@/shared/lib/ask-handoff";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { canStartOver, focusOnReady, isComposing, isTypingField, opensInThisTab, scrollsPage } from "../_internal/client/rules";
import { canRetry } from "../_internal/client/state";
import { MESSAGE_MAX_CHARS, TURNS_PER_CONVERSATION } from "../_internal/constants";
import type { ConversationView, TurnView } from "../_internal/types";
import { useChat, type Chat } from "./use-chat";

/** From this many characters the counter shows. */
const COUNT_FROM = 400;

const LINK = `font-semibold text-brand-ink hover:underline ${FOCUS_RING}`;
const BUBBLE_YOU = "max-w-[85%] self-end whitespace-pre-wrap rounded-[14px] bg-brand-deep px-3.5 py-2 text-body text-on-brand [overflow-wrap:anywhere]";
const BUBBLE_BOT = "flex max-w-[92%] flex-col gap-2 self-start rounded-[14px] bg-soft px-3.5 py-2.5 text-body text-ink";
const NOTE = "self-start rounded-[12px] border border-line bg-surface px-3.5 py-2.5 text-body text-ink-2";
/** A small secondary button: it sits in the panel's header beside the icon buttons. */
const START_OVER = `inline-flex h-9 shrink-0 items-center rounded-[10px] border border-line bg-surface px-3 text-note font-bold text-brand-ink hover:bg-soft ${FOCUS_RING}`;
/** A notice that takes the focus when the box closes and no button is there to take it (see ChatThreadView). */
const CLOSED_NOTE = `${NOTE} focus:outline-none`;

/**
 * "Start a new conversation", once the conversation has a turn and nothing is being sent (see canStartOver): in the
 * panel's header and above the thread on the chat page.
 */
export function ChatStartOver({ chat }: { chat: Chat }) {
  const t = useT();
  if (!canStartOver(chat.state)) return null;
  return (
    <button type="button" className={START_OVER} onClick={chat.startOver} data-chat-new>
      {t("chat.new")}
    </button>
  );
}

/**
 * One question and what came of it. `lang`: the conversation's language, on what the person and the assistant said
 * (it may differ from the page's); the screen's own words keep the page's.
 */
function Turn({ turn, chat, askAllowed, last, lang }: { turn: TurnView; chat: Chat; askAllowed: boolean; last: boolean; lang: string | undefined }) {
  const t = useT();
  const locale = useLocale();
  const pressed = (value: "UP" | "DOWN") => turn.feedback === value;
  const toggle = (value: "UP" | "DOWN") => chat.mark(turn.id, pressed(value) ? null : value);
  const mark = (on: boolean) =>
    `inline-flex size-8 items-center justify-center rounded-[10px] border border-line ${on ? "bg-brand-deep text-on-brand" : "bg-surface text-ink-2 hover:bg-soft"} ${FOCUS_RING}`;

  return (
    <>
      <p className={BUBBLE_YOU}>
        <span className="sr-only">{t("chat.you")}: </span>
        <span lang={lang}>{turn.question}</span>
      </p>
      {turn.outcome === "ANSWERED" ? (
        <div className={BUBBLE_BOT} data-testid="chat-answer">
          <span className="sr-only">{t("chat.assistant")}: </span>
          {/* Plain text on purpose: never HTML, never Markdown, and a URL in it is not a link (spec 3 §8). */}
          <p lang={lang} className="whitespace-pre-wrap [overflow-wrap:anywhere]">
            {turn.answer}
          </p>
          {turn.sources.length > 0 ? (
            <div className="flex flex-col gap-1 border-t border-line pt-2 text-note">
              <span className="font-semibold text-ink-2">{t("chat.sources")}</span>
              <ul lang={lang} className="flex flex-col gap-0.5">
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
            <Link
              href={`/${locale}/ask`}
              className={`${BTN_SECONDARY} self-start`}
              onClick={(event) => {
                // Only for a click that opens the form in this tab: another tab has a storage of its own.
                if (opensInThisTab(event, event.currentTarget)) putAskTitle(turn.question);
              }}
            >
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
  const root = useRef<HTMLDivElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const scrollPhase = useRef(chat.state.phase);
  const input = useRef<HTMLTextAreaElement>(null);
  const phaseBefore = useRef(chat.state.phase);
  const { state } = chat;
  const count = Array.from(draft).length;
  const tooLong = count > MESSAGE_MAX_CHARS;
  const closed = state.full || state.problem?.kind === "disabled" || state.problem?.kind === "budget";
  const lang = state.locale ?? undefined;

  // Keep the newest message in view. The panel scrolls its own log (never the page under it), also once loaded. The
  // page scrolls only after a send and when its answer arrives (see scrollsPage), so it opens at its top.
  useEffect(() => {
    if (variant === "panel") {
      if (log.current) log.current.scrollTop = log.current.scrollHeight;
      return;
    }
    const before = scrollPhase.current;
    scrollPhase.current = state.phase;
    if (scrollsPage(before, state.phase)) end.current?.scrollIntoView({ block: "end" });
  }, [state.turns.length, state.pending, state.problem, state.phase, variant]);

  // The message box takes the focus when something can be typed again (see focusOnReady), but never from a link or
  // a mark button the person moved to inside the thread, nor from a field of the page they are typing in (the panel is
  // not modal from 640px up). A box in a closed (hidden) panel cannot take it. When the box is gone (full, closed for
  // today, switched off), "start a new conversation" takes the focus, else the notice that says why.
  useEffect(() => {
    const before = phaseBefore.current;
    phaseBefore.current = state.phase;
    if (!focusOnReady(variant, before, state.phase)) return;
    const active = document.activeElement;
    const own = root.current?.closest("[data-chat-scope]") ?? root.current;
    if (active && active !== input.current && (own?.contains(active) || isTypingField(active as HTMLElement))) return;
    if (input.current) return input.current.focus();
    own?.querySelector<HTMLElement>("[data-chat-new]:not(:disabled), [data-chat-closed]")?.focus();
  }, [state.phase, variant]);

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (state.phase !== "ready" || tooLong || draft.trim() === "") return;
    // A refusal that offers no retry gives the message back, into the box if nothing was typed there since.
    chat.send(draft, (message) => setDraft((now) => (now === "" ? message : now)));
    setDraft("");
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends, Shift+Enter is a new line; never while a Thai or other composition is open (see isComposing).
    if (event.key === "Enter" && !event.shiftKey && !isComposing(event.nativeEvent)) submit(event);
  };

  return (
    <div className={`flex min-h-0 flex-col ${variant === "panel" ? "h-full" : "min-h-[28rem] rounded-[16px] border border-line bg-surface"}`} data-testid="chat-thread" ref={root}>
      {variant === "page" && canStartOver(state) ? (
        <div className="flex justify-end border-b border-line px-4 py-2.5">
          <ChatStartOver chat={chat} />
        </div>
      ) : null}
      {/* A log is a polite live region of its own: what is added is read once; no alert inside it (it would be read twice). */}
      <div ref={log} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4" role="log" aria-label={t("chat.log")}>
        <p className="text-note text-ink-muted">
          {t("chat.notice")}{" "}
          <Link href={`/${locale}/privacy`} className={LINK}>
            {t("chat.notice.policy")}
          </Link>
        </p>
        {state.phase === "loading" ? <p className="text-note text-ink-muted">{t("chat.loading")}</p> : null}
        {state.turns.map((turn, index) => (
          <Turn key={turn.id} turn={turn} chat={chat} askAllowed={askAllowed} last={index === state.turns.length - 1 && !state.problem} lang={lang} />
        ))}
        {state.pending !== null ? (
          <>
            <p className={BUBBLE_YOU}>
              <span className="sr-only">{t("chat.you")}: </span>
              <span lang={lang}>{state.pending}</span>
            </p>
            <p className={`${NOTE} motion-safe:animate-pulse`} data-testid="chat-thinking">
              {t("chat.thinking")}
            </p>
          </>
        ) : null}
        {state.problem?.kind === "failed" ? (
          <div className={`${NOTE} flex flex-col gap-2`} data-testid="chat-error">
            <p>{t("chat.error")}</p>
            {canRetry(state) ? (
              <button type="button" className={`${BTN_SECONDARY} self-start`} onClick={chat.retry}>
                {t("chat.retry")}
              </button>
            ) : null}
          </div>
        ) : null}
        {state.problem?.kind === "invalid" ? (
          <p className={NOTE} data-testid="chat-invalid">
            {t("chat.invalid")}
          </p>
        ) : null}
        {state.problem?.kind === "limited" ? (
          <p className={NOTE} data-testid="chat-limited">
            {t("chat.limited", { minutes: Math.max(1, Math.ceil(state.problem.retryAfterSec / 60)) })}
          </p>
        ) : null}
        {state.problem?.kind === "unavailable" ? (
          <p className={NOTE}>
            {t("chat.unavailable")}
          </p>
        ) : null}
        {state.problem?.kind === "budget" ? (
          <p className={CLOSED_NOTE} tabIndex={-1} data-chat-closed data-testid="chat-budget">
            {t("chat.budget")}{" "}
            <Link href={`/${locale}/search`} className={LINK}>
              {t("chat.budget.search")}
            </Link>
          </p>
        ) : null}
        {state.problem?.kind === "disabled" ? (
          <p className={CLOSED_NOTE} tabIndex={-1} data-chat-closed>
            {t("chat.disabled")}
          </p>
        ) : null}
        {state.full ? (
          <div className={`${NOTE} flex flex-col gap-2`} data-testid="chat-full">
            <p>{t("chat.full", { max: TURNS_PER_CONVERSATION })}</p>
            <button type="button" className={`${BTN_SECONDARY} self-start`} onClick={chat.startOver} data-chat-new>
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
              ref={input}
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
                {t("chat.input.count", { count, max: MESSAGE_MAX_CHARS })}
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

/**
 * A conversation with the chatbot (spec 3 §8): the same component in the floating panel and on the full page.
 * `onTurn`: runs after each answer the server gave a turn for. `onLeave`: see useChat.
 */
export function ChatThread({
  askAllowed,
  variant,
  initial,
  onTurn,
  onLeave,
}: {
  askAllowed: boolean;
  variant: "panel" | "page";
  initial?: ConversationView;
  onTurn?: () => void;
  onLeave?: (why: "new" | "gone") => void;
}) {
  const chat = useChat(initial, onTurn, onLeave);
  return <ChatThreadView chat={chat} askAllowed={askAllowed} variant={variant} />;
}
