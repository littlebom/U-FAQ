import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { ArrowLeft } from "lucide-react";
import { getCurrentUser } from "@/features/auth/server";
import { ChatConversationThread } from "@/features/chat";
import { getConversation } from "@/features/chat/server";
import { getChatSettings, getQuestionSettings, getSettings, siteNameOf } from "@/features/settings/server";
import { AccountTabs } from "@/shared/components/account-tabs";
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
  // A malformed id is the same 404, before the sign-in redirect: the callbackURL only ever carries a uuid.
  if (!z.uuid().safeParse(id).success) notFound();
  const user = await getCurrentUser();
  if (!user) redirect(`/${locale}/login?callbackURL=${encodeURIComponent(`/${locale}/chat/${id}`)}`);
  const view = await getConversation(id, { userId: user.id, token: null });
  if (!view) notFound();
  const t = makeT(locale);

  return (
    <>
      <PortalHeader locale={locale} />
      <main className="page pb-16">
        <AccountTabs locale={locale} current="chat" chat here="section" />
        <div className="page-head mt-6">
          <Link href={`/${locale}/chat`} className="back">
            <ArrowLeft aria-hidden />
            {t("chat.mine.back")}
          </Link>
          <div className="head-row">
            {/* The first question is in the conversation's language, which may differ from the page's. */}
            <h1 className="[overflow-wrap:anywhere]" lang={view.turns[0] ? view.locale : undefined}>
              {view.turns[0]?.question ?? t("chat.page.title")}
            </h1>
          </div>
        </div>
        <div className="mt-6 max-w-[800px]">
          <ChatConversationThread key={view.id} askAllowed={questionMode !== "CLOSED"} initial={view} />
        </div>
      </main>
      <PortalFooter locale={locale} contactEmail={settings.contactEmail} />
    </>
  );
}
