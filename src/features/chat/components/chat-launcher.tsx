"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";
import { Maximize2, MessageCircle, X } from "lucide-react";
import { FOCUS_RING } from "@/shared/components/ui";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { closesOnKey, closesOnLinkClick, tabCycle } from "../_internal/client/rules";
import { ChatStartOver, ChatThreadView } from "./chat-thread";
import { useChat } from "./use-chat";

/** Pages without the button: the sign-in page, and the chat page itself (spec 3 §8). */
const HIDDEN = /^\/(th|en)\/(login|chat)(\/|$)/;

const ICON_BUTTON = `inline-flex size-9 items-center justify-center rounded-[10px] text-ink-2 hover:bg-soft ${FOCUS_RING}`;

/** Below Tailwind's `sm` (40rem, 640px) the panel covers the screen and is modal. */
const SMALL = "(width < 40rem)";
const subscribeSmall = (onChange: () => void) => {
  const query = window.matchMedia(SMALL);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
const isSmall = () => window.matchMedia(SMALL).matches;
/** The server renders the non-modal panel; the browser corrects it at once below 640px. */
const isSmallOnServer = () => false;

/** What Tab may land on inside the panel, in order. */
const FOCUSABLE = 'a[href], button:not(:disabled), textarea:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])';

/** The panel's header and its conversation: mounted at the first open, so a page makes no chat request before. */
function ChatPanel({ askAllowed, titleId, onClose }: { askAllowed: boolean; titleId: string; onClose: () => void }) {
  const t = useT();
  const locale = useLocale();
  const chat = useChat();
  return (
    <>
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <h2 id={titleId} className="text-card font-bold text-ink">
          {t("chat.title")}
        </h2>
        <div className="flex items-center gap-1">
          <ChatStartOver chat={chat} />
          <Link href={`/${locale}/chat`} className={ICON_BUTTON} aria-label={t("chat.fullPage")} title={t("chat.fullPage")}>
            <Maximize2 aria-hidden className="size-4" />
          </Link>
          <button type="button" className={ICON_BUTTON} aria-label={t("chat.close")} onClick={onClose}>
            <X aria-hidden className="size-4" />
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1">
        <ChatThreadView chat={chat} askAllowed={askAllowed} variant="panel" />
      </div>
    </>
  );
}

/**
 * The chatbot's floating button, bottom right of every Portal page, and the panel it opens. Below 640px the panel
 * covers the screen and is modal (aria-modal, Tab stays inside); from 640px up it sits beside the page, which stays
 * usable. The layout renders this only while the chatbot is on.
 */
export function ChatLauncher({ askAllowed }: { askAllowed: boolean }) {
  const t = useT();
  const pathname = usePathname();
  const titleId = useId();
  const [open, setOpen] = useState(false);
  // The panel is mounted at the first open and then stays (hidden while closed), so a message on its way survives
  // closing it; before the first open a page makes no chat request at all.
  const [opened, setOpened] = useState(false);
  const wasOpen = useRef(false);
  const opener = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const small = useSyncExternalStore(subscribeSmall, isSmall, isSmallOnServer);
  const hidden = HIDDEN.test(pathname ?? "");

  // On a page without the button (the chat page, the sign-in page), reached with the panel open, the panel closes:
  // it does not come back open by itself on the next page. Adjusted while rendering, as React does for state that
  // follows a prop (https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes).
  const [hiddenBefore, setHiddenBefore] = useState(hidden);
  if (hidden !== hiddenBefore) {
    setHiddenBefore(hidden);
    if (hidden) setOpen(false);
  }

  // A link inside the panel (a source, the ask form, the full page) changes the page: the panel closes. A click that
  // opens the link in another tab or window leaves it open (see closesOnLinkClick).
  const closeOnLink = (event: MouseEvent<HTMLDivElement>) => {
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
    if (closesOnLinkClick(event, link)) setOpen(false);
  };

  // After the panel closed (Escape, the close button, a link), the focus goes back to the round button. This runs
  // after the re-render, so the button is visible again also below 640px.
  useEffect(() => {
    if (wasOpen.current && !open) opener.current?.focus();
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // Opening again a panel whose conversation is already loaded: the box can take the focus at once. On the first
    // open the box is still disabled while it loads, and the thread itself focuses it once it is ready.
    panel.current?.querySelector<HTMLTextAreaElement>("textarea:not(:disabled)")?.focus();
    const onKey = (event: KeyboardEvent) => {
      // Escape also cancels a Thai (or other) composition: that one is not for the panel (see closesOnKey).
      if (closesOnKey(event)) return setOpen(false);
      // Below 640px the panel is modal: Tab and Shift+Tab go round inside it (see tabCycle).
      if (event.key !== "Tab" || !small || !panel.current) return;
      const inside = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((element) => element.getClientRects().length > 0);
      const to = tabCycle(inside.length, inside.indexOf(document.activeElement as HTMLElement), event.shiftKey);
      if (to === null) return;
      event.preventDefault();
      inside[to].focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, small]);

  if (hidden) return null;

  return (
    <>
      {opened ? (
        <div
          ref={panel}
          hidden={!open}
          role="dialog"
          aria-modal={open && small ? true : undefined}
          aria-labelledby={titleId}
          data-chat-scope
          onClick={closeOnLink}
          className="fixed inset-0 z-50 flex flex-col bg-surface sm:inset-auto sm:bottom-24 sm:right-6 sm:h-[min(640px,calc(100dvh-8rem))] sm:w-[400px] sm:rounded-[16px] sm:border sm:border-line sm:shadow-[var(--shadow-float)]"
          data-testid="chat-panel"
        >
          <ChatPanel askAllowed={askAllowed} titleId={titleId} onClose={() => setOpen(false)} />
        </div>
      ) : null}
      <button
        ref={opener}
        type="button"
        className={`fixed bottom-6 right-6 z-40 inline-flex size-14 items-center justify-center rounded-full bg-brand-deep text-on-brand shadow-[var(--shadow-float)] hover:brightness-110 ${FOCUS_RING} ${open ? "max-sm:hidden" : ""}`}
        aria-label={open ? t("chat.close") : t("chat.open")}
        aria-expanded={open}
        onClick={() => {
          setOpened(true);
          setOpen((now) => !now);
        }}
        data-testid="chat-launcher"
      >
        {open ? <X aria-hidden className="size-6" /> : <MessageCircle aria-hidden className="size-6" />}
      </button>
    </>
  );
}
