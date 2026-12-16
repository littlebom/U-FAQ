import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AccountAccess, AccountDetails } from "@/features/auth";
import { AccountIdentityCard, AccountInfoCard, getCurrentUser, memberSince, type AccountStat } from "@/features/auth/server";
import { RecentConversations } from "@/features/chat/server";
import { RecentQuestions } from "@/features/questions/server";
import { getChatSettings, getQuestionSettings, getSettings, siteNameOf } from "@/features/settings/server";
import { AccountCard } from "@/shared/components/account-card";
import { AccountTabs } from "@/shared/components/account-tabs";
import { PortalFooter } from "@/shared/components/portal-footer";
import { PortalHeader } from "@/shared/components/portal-header";
import { FOCUS_RING } from "@/shared/components/ui";
import { isLocale } from "@/shared/lib/i18n/config";
import { makeT, translate } from "@/shared/lib/i18n/translate";
import { logger } from "@/shared/lib/infra/logger";
import { loadAccountOverview } from "./overview";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: `${translate(locale, "account.title")} · ${siteNameOf(await getSettings(), locale)}`, robots: { index: false, follow: false } };
}

/** "Member since", or null when it could not be read: the card then leaves the line out. */
async function since(userId: string): Promise<Date | null> {
  try {
    return await memberSince(userId);
  } catch (err) {
    logger.error("member since not loaded", { component: "auth", userId, err: err instanceof Error ? err.name : typeof err });
    return null;
  }
}

/**
 * /[locale]/account (spec §9): the section tabs, then an aside with the identity and info cards and a main column with
 * the personal details, the recent questions, the recent conversations (chatbot on) and access. One column below 1021px.
 */
export default async function AccountPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();

  const user = await getCurrentUser();
  if (!user) redirect(`/${locale}/login?callbackURL=${encodeURIComponent(`/${locale}/account`)}`);

  const [{ chatEnabled }, { questionMode }, settings, created] = await Promise.all([getChatSettings(), getQuestionSettings(), getSettings(), since(user.id)]);
  const overview = await loadAccountOverview(user, { chat: chatEnabled });
  const t = makeT(locale);
  // Formatted here, on the server, in Bangkok time: Thai shows the Buddhist year, as every date of the Portal does.
  const month = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", { month: "long", year: "numeric", timeZone: "Asia/Bangkok" });
  const questions = overview.questions.ok ? overview.questions.value : null;
  const conversations = overview.conversations?.ok ? overview.conversations.value : null;
  const stats: AccountStat[] = [
    { label: "account.stats.asked", value: questions?.asked ?? null },
    { label: "account.stats.answered", value: questions?.answered ?? null },
    ...(overview.conversations ? [{ label: "account.stats.chats", value: conversations?.total ?? null }] : []),
  ];
  const seeAll = (href: string, title: string, testId: string) => (
    <Link href={href} data-testid={testId} className={`text-body font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}>
      {t("account.seeAll")}
      <span className="sr-only">: {title}</span>
    </Link>
  );
  const failed = <p className="text-body text-ink-2" role="status">{t("account.recent.failed")}</p>;

  return (
    <>
      <PortalHeader locale={locale} />
      <main className="page pb-16">
        <AccountTabs locale={locale} current="account" chat={chatEnabled} />
        <div className="page-head mt-6">
          <div className="head-row">
            <h1>{t("account.title")}</h1>
          </div>
          <p className="sec-sub text-body">{t("account.sub")}</p>
        </div>
        <div className="mt-6 grid items-start gap-6 min-[1021px]:grid-cols-[320px_minmax(0,1fr)] min-[1021px]:gap-7">
          <aside className="grid min-w-0 gap-5">
            <AccountIdentityCard
              locale={locale}
              user={{ name: user.name, email: user.email, role: user.role }}
              memberSince={created ? month.format(created) : null}
              stats={stats}
            />
            <AccountInfoCard locale={locale} user={{ email: user.email, role: user.role, locale: user.locale }} />
          </aside>
          <div className="grid min-w-0 gap-6">
            <AccountCard id="account-details-title" title={t("account.details.title")}>
              <AccountDetails user={{ name: user.name, locale: user.locale }} />
            </AccountCard>
            <AccountCard
              id="account-questions-title"
              title={t("account.recentQuestions.title")}
              action={seeAll(`/${locale}/account/questions`, t("account.questions.title"), "account-questions")}
            >
              {questions ? <RecentQuestions rows={questions.recent} locale={locale} askAllowed={questionMode !== "CLOSED"} /> : failed}
            </AccountCard>
            {overview.conversations ? (
              <AccountCard
                id="account-chat-title"
                title={t("account.recentChats.title")}
                action={seeAll(`/${locale}/chat`, t("account.chat.title"), "account-chat")}
              >
                {conversations ? <RecentConversations items={conversations.recent} locale={locale} /> : failed}
              </AccountCard>
            ) : null}
            <AccountCard id="account-access-title" title={t("account.access.title")}>
              <AccountAccess staff={user.role !== "USER"} locale={locale} />
            </AccountCard>
          </div>
        </div>
      </main>
      <PortalFooter locale={locale} contactEmail={settings.contactEmail} />
    </>
  );
}
