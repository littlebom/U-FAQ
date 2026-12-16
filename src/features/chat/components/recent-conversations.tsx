import Link from "next/link";
import { FOCUS_RING } from "@/shared/components/ui";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import type { MyConversation } from "../_internal/types";

/**
 * The account page's "Recent conversations" (server-rendered): the newest of the account's conversations with the
 * chatbot, each a link to its page by its first question (in the conversation's language) with the day of its last
 * message (Bangkok time). With none, a line and a link to the assistant.
 */
export function RecentConversations({ items, locale }: { items: MyConversation[]; locale: Locale }) {
  const t = makeT(locale);
  if (items.length === 0) {
    return (
      <div className="flex flex-col gap-1 text-body text-ink-2" data-testid="account-chat-empty">
        <p>{t("chat.mine.empty")}</p>
        <p>
          <Link href={`/${locale}/chat`} className={`font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}>
            {t("account.recentChats.start")}
          </Link>
        </p>
      </div>
    );
  }
  const date = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", { dateStyle: "medium", timeZone: "Asia/Bangkok" });
  return (
    <ul className="flex flex-col divide-y divide-line" data-testid="account-recent-chats">
      {items.map((item) => (
        <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-3 first:pt-0 last:pb-0">
          <Link
            href={`/${locale}/chat/${item.id}`}
            lang={item.title ? item.locale : undefined}
            className={`min-w-0 flex-1 basis-60 text-body font-semibold text-brand-ink [overflow-wrap:anywhere] hover:underline ${FOCUS_RING}`}
          >
            {item.title || t("chat.mine.untitled")}
          </Link>
          <span className="shrink-0 text-note text-ink-muted">{date.format(new Date(item.lastMessageAt))}</span>
        </li>
      ))}
    </ul>
  );
}
