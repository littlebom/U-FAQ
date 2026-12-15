"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { Maximize2, MessageCircle, X } from "lucide-react";
import { FOCUS_RING } from "@/shared/components/ui";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { closesOnKey } from "../_internal/client/rules";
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
  // The panel is mounted at the first open and then stays (hidden while closed), so a message on its way survives
  // closing it; before the first open a page makes no chat request at all.
  const [opened, setOpened] = useState(false);
  const wasOpen = useRef(false);
  const opener = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  // A link inside the panel (a source, the ask form, the full page) changes the page: the panel closes. A click that
  // opens the link in another tab or window leaves it open.
  const closeOnLink = (event: MouseEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (event.target instanceof Element && event.target.closest("a[href]")) setOpen(false);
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
      if (closesOnKey(event)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  if (HIDDEN.test(pathname ?? "")) return null;

  return (
    <>
      {opened ? (
        <div
          ref={panel}
          hidden={!open}
          role="dialog"
          aria-labelledby={titleId}
          onClick={closeOnLink}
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
                onClick={() => setOpen(false)}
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
