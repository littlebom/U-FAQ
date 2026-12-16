import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getCurrentUser } from "@/features/auth/server";
import { VerifyButton } from "@/features/questions";
import { AskerQuestionView, getMyQuestion, getMyQuestionRef } from "@/features/questions/server";
import { getChatSettings, getSettings, siteNameOf } from "@/features/settings/server";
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
  // Never the question's own title: a page title ends up in history and in shared screens.
  return {
    title: `${translate(locale, "qtrack.title")} | ${siteNameOf(await getSettings(), locale)}`,
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

/**
 * /[locale]/account/questions/<id> (plan 2D): one of the account's questions. Another account's, and a missing one, are
 * the same 404. A claimed question still waiting for confirmation gets the link page's confirm button: the same POST,
 * with the question's signed ref made here for its owner only.
 */
export default async function MyQuestionPage({ params }: Props) {
  const { locale, id } = await params;
  if (!isLocale(locale)) notFound();
  const user = await getCurrentUser();
  if (!user) redirect(`/${locale}/login?callbackURL=${encodeURIComponent(`/${locale}/account/questions/${id}`)}`);
  const question = await getMyQuestion(user.id, id);
  if (!question) notFound();
  const ref = question.status === "PENDING_VERIFY" ? await getMyQuestionRef(user.id, question.id) : null;
  const t = makeT(locale);
  const [settings, { chatEnabled }] = await Promise.all([getSettings(), getChatSettings()]);

  return (
    <>
      <PortalHeader locale={locale} />
      <main className="page pb-16">
        <AccountTabs locale={locale} current="questions" chat={chatEnabled} here="section" />
        <div className="page-head mt-6">
          <Link href={`/${locale}/account/questions`} className="back">
            <ArrowLeft aria-hidden />
            {t("myq.back")}
          </Link>
          <div className="head-row">
            <h1>{t("qtrack.title")}</h1>
          </div>
        </div>
        <AskerQuestionView
          question={question}
          locale={locale}
          attachmentHref={(fileId) => `/api/v1/account/questions/${question.id}/attachments/${fileId}`}
          verify={ref ? <VerifyButton questionRef={ref} /> : null}
        />
      </main>
      <PortalFooter locale={locale} contactEmail={settings.contactEmail} />
    </>
  );
}
