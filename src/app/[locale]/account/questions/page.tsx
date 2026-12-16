import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { getCurrentUser } from "@/features/auth/server";
import { myQuestionsView } from "@/features/questions";
import { claimQuestions, listMyQuestions, MyQuestionsList } from "@/features/questions/server";
import { getChatSettings, getQuestionSettings, getSettings, siteNameOf } from "@/features/settings/server";
import { AccountTabs } from "@/shared/components/account-tabs";
import { PortalFooter } from "@/shared/components/portal-footer";
import { PortalHeader } from "@/shared/components/portal-header";
import { FOCUS_RING } from "@/shared/components/ui";
import { isLocale } from "@/shared/lib/i18n/config";
import { makeT, translate } from "@/shared/lib/i18n/translate";
import { logger } from "@/shared/lib/infra/logger";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const pageParam = z.coerce.number().int().min(1).max(10_000).catch(1);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return {
    title: `${translate(locale, "myq.title")} | ${siteNameOf(await getSettings(), locale)}`,
    robots: { index: false, follow: false },
  };
}

/**
 * /[locale]/account/questions (plan 2D): the questions of the signed-in account. Opening it first claims the questions
 * asked from the account's address without signing in; a failed claim still shows the list.
 */
export default async function MyQuestionsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const user = await getCurrentUser();
  if (!user) redirect(`/${locale}/login?callbackURL=${encodeURIComponent(`/${locale}/account/questions`)}`);

  try {
    await claimQuestions(user);
  } catch (err) {
    logger.error("questions not claimed", {
      component: "questions",
      userId: user.id,
      err: err instanceof Error ? err.name : typeof err,
    });
  }

  const t = makeT(locale);
  const raw = (await searchParams).page;
  const page = pageParam.parse(Array.isArray(raw) ? raw[0] : raw);
  const [{ data, meta }, settings, { questionMode }, { chatEnabled }] = await Promise.all([
    listMyQuestions(user.id, page),
    getSettings(),
    getQuestionSettings(),
    getChatSettings(),
  ]);
  const pageHref = (to: number) => (to > 1 ? `/${locale}/account/questions?page=${to}` : `/${locale}/account/questions`);
  const view = myQuestionsView(meta);
  if (view.redirectTo !== null) redirect(pageHref(view.redirectTo));

  return (
    <>
      <PortalHeader locale={locale} />
      <main className="page pb-16">
        <AccountTabs locale={locale} current="questions" chat={chatEnabled} />
        <div className="page-head mt-6">
          <Link href={`/${locale}/account`} className="back">
            <ArrowLeft aria-hidden />
            {t("myq.backAccount")}
          </Link>
          <div className="head-row">
            <h1>{t("myq.title")}</h1>
          </div>
          <p className="sec-sub text-body">{t("myq.sub")}</p>
        </div>
        <div className="mt-6 flex flex-col gap-6">
          {!view.empty ? (
            <MyQuestionsList rows={data} locale={locale} />
          ) : (
            <div className="flex flex-col gap-2 text-body text-ink-2" data-testid="myq-empty">
              <p>{t("myq.empty")}</p>
              {questionMode !== "CLOSED" ? (
                <p>
                  <Link href={`/${locale}/ask`} className={`font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}>
                    {t("myq.ask")}
                  </Link>
                </p>
              ) : null}
            </div>
          )}
          {meta.totalPages > 1 ? (
            <nav className="pager" aria-label={t("myq.pager.label")}>
              {meta.page > 1 ? (
                <Link href={pageHref(meta.page - 1)} className={`btn-sm ${FOCUS_RING}`}>
                  {t("myq.pager.prev")}
                </Link>
              ) : null}
              <span className="at">{t("myq.pager.at", { page: meta.page, total: meta.totalPages })}</span>
              {meta.page < meta.totalPages ? (
                <Link href={pageHref(meta.page + 1)} className={`btn-sm ${FOCUS_RING}`}>
                  {t("myq.pager.next")}
                </Link>
              ) : null}
            </nav>
          ) : null}
        </div>
      </main>
      <PortalFooter locale={locale} contactEmail={settings.contactEmail} />
    </>
  );
}
