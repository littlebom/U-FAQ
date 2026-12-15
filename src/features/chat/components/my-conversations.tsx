"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { FOCUS_RING } from "@/shared/components/ui";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { deleteConversation } from "../_internal/client/api";
import { forgetDeletedChat } from "../_internal/client/session";
import type { MyConversationPage } from "../_internal/types";

/**
 * The account panel's button shape, smaller: `btn-danger` is not in the contrast tests (src/shared/styles), so the
 * destructive confirm uses the account panel's red, as "ลบบัญชี" does.
 */
const BUTTON = "inline-flex h-9 items-center justify-center rounded-[10px] px-3.5 text-body font-bold disabled:opacity-60";

/** The signed-in account's conversations with the chatbot (spec 3 §8): newest first, each reopened or deleted. */
export function MyConversations({ page }: { page: MyConversationPage }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  /** the row asking "delete for good?" */
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  /** where the focus goes once the confirm group has closed: the row's bin (cancel) or the heading (deleted) */
  const focusAfter = useRef<{ bin: string } | "heading" | null>(null);
  const section = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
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
    // The tab's conversation is forgotten, and a thread showing it starts over.
    forgetDeletedChat(id);
    focusAfter.current = "heading";
    setAsking(null);
    router.refresh();
  };

  const cancel = (id: string) => {
    focusAfter.current = { bin: id };
    setAsking(null);
  };

  // The confirm group opens with the focus on its cancel button; when it closes, the focus goes back to the row's bin
  // (cancelled) or to the heading (deleted: the row is gone).
  useEffect(() => {
    if (asking) {
      section.current?.querySelector<HTMLButtonElement>('[data-chat-cancel]')?.focus();
      return;
    }
    const after = focusAfter.current;
    focusAfter.current = null;
    if (after === "heading") heading.current?.focus();
    else if (after) section.current?.querySelector<HTMLButtonElement>(`[data-chat-bin="${after.bin}"]`)?.focus();
  }, [asking]);

  return (
    <section ref={section} aria-labelledby="my-conversations-title" className="flex flex-col gap-3" data-testid="my-conversations">
      <div>
        <h2 id="my-conversations-title" ref={heading} tabIndex={-1} className="text-section font-bold text-ink focus:outline-none">
          {t("chat.mine.title")}
        </h2>
        <p className="text-note text-ink-muted">{t("chat.mine.sub")}</p>
      </div>
      {page.items.length === 0 ? (
        <p className="text-body text-ink-2">{t("chat.mine.empty")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line rounded-[12px] border border-line bg-surface">
          {page.items.map((item) => {
            // A conversation without a first question (it should not happen) is still named.
            const title = item.title.trim() === "" ? t("chat.mine.untitled") : item.title;
            return (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <Link href={`/${locale}/chat/${item.id}`} lang={title === item.title ? item.locale : undefined} className={`font-semibold text-brand-ink [overflow-wrap:anywhere] hover:underline ${FOCUS_RING}`}>
                    {title}
                  </Link>
                  <span className="text-note text-ink-muted">
                    {t("chat.mine.turns", { count: item.turns })} · {date.format(new Date(item.lastMessageAt))}
                  </span>
                </div>
                {asking === item.id ? (
                  <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("chat.mine.delete.ask")}>
                    <span className="text-body font-semibold text-[var(--tone-red-ink)]">{t("chat.mine.delete.ask")}</span>
                    <button type="button" className={`${BUTTON} bg-[var(--tone-red-ink)] text-white dark:text-[#1a0b0b] ${FOCUS_RING}`} disabled={busy} onClick={() => void remove(item.id)}>
                      {t("chat.mine.delete.confirm")}
                    </button>
                    <button type="button" className={`${BUTTON} bg-soft text-ink ${FOCUS_RING}`} disabled={busy} onClick={() => cancel(item.id)} data-chat-cancel>
                      {t("chat.mine.delete.cancel")}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className={`inline-flex size-9 items-center justify-center rounded-[10px] text-ink-2 hover:bg-soft ${FOCUS_RING}`}
                    aria-label={t("chat.mine.delete.of", { title })}
                    data-chat-bin={item.id}
                    onClick={() => {
                      setFailed(false);
                      setAsking(item.id);
                    }}
                  >
                    <Trash2 aria-hidden className="size-4" />
                  </button>
                )}
              </li>
            );
          })}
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
