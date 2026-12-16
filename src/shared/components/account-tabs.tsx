import Link from "next/link";
import { MessageCircleQuestion, MessagesSquare, UserRound } from "lucide-react";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import { FOCUS_RING } from "./ui";

export type AccountTab = "account" | "questions" | "chat";

/**
 * The section strip of a signed-in person's pages: My account, My questions and, while the chatbot is on, My
 * conversations. Real links; on a narrow screen the strip scrolls sideways. `here`: "page" when the current tab's link is
 * the open page (aria-current="page"), "section" on a page inside that section, such as one question or one conversation
 * (aria-current="true").
 */
export function AccountTabs({ locale, current, chat, here = "page" }: { locale: Locale; current: AccountTab; chat: boolean; here?: "page" | "section" }) {
  const t = makeT(locale);
  const tabs = [
    { tab: "account" as const, href: `/${locale}/account`, label: t("account.title"), Icon: UserRound },
    { tab: "questions" as const, href: `/${locale}/account/questions`, label: t("account.questions.title"), Icon: MessageCircleQuestion },
    ...(chat ? [{ tab: "chat" as const, href: `/${locale}/chat`, label: t("account.chat.title"), Icon: MessagesSquare }] : []),
  ];
  return (
    <nav aria-label={t("account.tabs.label")} className="tabs -mx-1 mb-0 mt-5 flex-nowrap overflow-x-auto p-1" data-testid="account-tabs">
      {tabs.map(({ tab, href, label, Icon }) => (
        <Link
          key={tab}
          href={href}
          aria-current={tab === current ? (here === "page" ? "page" : "true") : undefined}
          className={`${tab === current ? "tab on" : "tab"} inline-flex shrink-0 items-center gap-2 whitespace-nowrap text-body ${FOCUS_RING}`}
        >
          <Icon aria-hidden className="size-4" />
          {label}
        </Link>
      ))}
    </nav>
  );
}
