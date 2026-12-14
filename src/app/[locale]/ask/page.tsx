import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { listPublicCategories } from "@/features/articles/server";
import { getCurrentUser } from "@/features/auth/server";
import { AskForm } from "@/features/questions";
import { getQuestionSettings, getSettings, siteNameOf } from "@/features/settings/server";
import { PortalFooter } from "@/shared/components/portal-footer";
import { PortalHeader } from "@/shared/components/portal-header";
import { FOCUS_RING } from "@/shared/components/ui";
import { isLocale } from "@/shared/lib/i18n/config";
import { makeT, translate } from "@/shared/lib/i18n/translate";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: `${translate(locale, "ask.title")} | ${siteNameOf(await getSettings(), locale)}`, robots: { index: false, follow: true } };
}

/** /[locale]/ask (spec 2 §6): the form, a sign-in first in LOGIN mode, or a notice while questions are closed. */
export default async function AskPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = makeT(locale);
  const [{ questionMode }, settings, user] = await Promise.all([getQuestionSettings(), getSettings(), getCurrentUser()]);
  if (questionMode === "LOGIN" && !user) redirect(`/${locale}/login?callbackURL=${encodeURIComponent(`/${locale}/ask`)}`);
  const categories = questionMode === "CLOSED" ? [] : (await listPublicCategories(locale)).map(({ id, name }) => ({ id, name }));

  return (
    <>
      <PortalHeader locale={locale} />
      <main className="page pb-16">
        <div className="page-head">
          <Link href={`/${locale}`} className="back">
            <ArrowLeft aria-hidden />
            {t("portal.back.home")}
          </Link>
          <div className="head-row">
            <h1>{questionMode === "CLOSED" ? t("ask.closed.title") : t("ask.title")}</h1>
          </div>
        </div>
        <div className="mt-6 max-w-[800px]">
          {questionMode === "CLOSED" ? (
            <div className="flex flex-col gap-2 text-body text-ink-2" data-testid="ask-closed">
              <p>{t("ask.closed.body")}</p>
              {settings.contactEmail ? (
                <p>
                  {t("ask.closed.contact")}{" "}
                  <a href={`mailto:${settings.contactEmail}`} className={`font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}>
                    {settings.contactEmail}
                  </a>
                </p>
              ) : null}
            </div>
          ) : (
            <AskForm categories={categories} account={user ? { name: user.name, email: user.email } : null} />
          )}
        </div>
      </main>
      <PortalFooter locale={locale} contactEmail={settings.contactEmail} />
    </>
  );
}
