import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { getCurrentUser } from "@/features/auth/server";
import { ChatPageThread, ChatThread, MyConversations } from "@/features/chat";
import { listMyConversations } from "@/features/chat/server";
import { getChatSettings, getQuestionSettings, getSettings, siteNameOf } from "@/features/settings/server";
import { AccountTabs } from "@/shared/components/account-tabs";
import { PortalFooter } from "@/shared/components/portal-footer";
import { PortalHeader } from "@/shared/components/portal-header";
import { isLocale } from "@/shared/lib/i18n/config";
import { makeT, translate } from "@/shared/lib/i18n/translate";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const pageParam = z.coerce.number().int().min(1).max(10_000).catch(1);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: `${translate(locale, "chat.page.title")} | ${siteNameOf(await getSettings(), locale)}`, robots: { index: false, follow: true } };
}

/**
 * /[locale]/chat (spec 3 §8): the tab's conversation with the chatbot on a page of its own and, for a signed-in person,
 * their conversations under it (?page=). 404 while the chatbot is off.
 */
export default async function ChatPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const [{ chatEnabled }, { questionMode }, settings] = await Promise.all([getChatSettings(), getQuestionSettings(), getSettings()]);
  if (!chatEnabled) notFound();
  const user = await getCurrentUser();
  const raw = (await searchParams).page;
  const page = pageParam.parse(Array.isArray(raw) ? raw[0] : raw);
  const mine = user ? await listMyConversations(user.id, page) : null;
  // A page beyond the last (the last row of a page was deleted): go to the last page that exists.
  if (mine && mine.items.length === 0 && mine.total > 0) {
    const last = Math.ceil(mine.total / mine.pageSize);
    redirect(last > 1 ? `/${locale}/chat?page=${last}` : `/${locale}/chat`);
  }
  const t = makeT(locale);
  // Dates are formatted here, on the server, in Bangkok time: the list (a client component) only shows them.
  const date = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });
  const rows = mine ? { ...mine, items: mine.items.map((item) => ({ ...item, when: date.format(new Date(item.lastMessageAt)) })) } : null;

  return (
    <>
      <PortalHeader locale={locale} />
      <main className="page pb-16">
        {/* A signed-in person's section tabs: an anonymous visitor of the chat page has no account. */}
        {user ? <AccountTabs locale={locale} current="chat" chat /> : null}
        <div className={user ? "page-head mt-6" : "page-head"}>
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
          {/* Signed in: the list under the thread follows each answer. */}
          {mine ? <ChatPageThread askAllowed={questionMode !== "CLOSED"} /> : <ChatThread askAllowed={questionMode !== "CLOSED"} variant="page" />}
        </div>
        {rows ? (
          <div className="mt-10 max-w-[800px]">
            <MyConversations page={rows} />
          </div>
        ) : null}
      </main>
      <PortalFooter locale={locale} contactEmail={settings.contactEmail} />
    </>
  );
}
