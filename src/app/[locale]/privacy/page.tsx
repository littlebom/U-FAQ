import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getSettings, preparePolicy, siteNameOf } from "@/features/settings/server";
import { PortalFooter } from "@/shared/components/portal-footer";
import { PortalHeader } from "@/shared/components/portal-header";
import { FOCUS_RING } from "@/shared/components/ui";
import { isLocale } from "@/shared/lib/i18n/config";
import { makeT, translate } from "@/shared/lib/i18n/translate";

// The page reads the settings: without this line Next prerenders /th/privacy and /en/privacy at build time.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return {
    title: `${translate(locale, "portal.privacy.title")} | ${siteNameOf(await getSettings(), locale)}`,
    alternates: {
      canonical: `/${locale}/privacy`,
      languages: { th: "/th/privacy", en: "/en/privacy", "x-default": "/th/privacy" },
    },
  };
}

/**
 * Spec §9: the privacy policy from the settings. Without an English text, /en shows the Thai one with a notice;
 * with no policy at all the page says so (it is linked from every Portal page, so it never answers 404).
 */
export default async function PrivacyPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = makeT(locale);
  const settings = await getSettings();
  const policy = preparePolicy(settings, locale);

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
            <h1>{t("portal.privacy.title")}</h1>
          </div>
        </div>

        {policy && policy.contentLocale !== locale ? (
          <p role="note" className="mt-6 rounded-[12px] bg-soft px-4 py-3 text-[14px] font-semibold text-ink-2" data-testid="policy-notice">
            {t("portal.privacy.thaiOnly")}
          </p>
        ) : null}

        {policy ? (
          // The HTML comes from preparePolicy: sanitized again on the way out (spec §10).
          <article
            className="ly-prose article-content mt-6 min-w-0"
            lang={policy.contentLocale}
            data-testid="policy-body"
            dangerouslySetInnerHTML={{ __html: policy.html }}
          />
        ) : (
          <p className="mt-8 text-ink-2" data-testid="policy-empty">
            {t("portal.privacy.empty")}
          </p>
        )}

        {settings.contactEmail ? (
          <p className="mt-8 text-[14.5px] text-ink-2" data-testid="policy-contact">
            {t("portal.privacy.contact")}{" "}
            <a href={`mailto:${settings.contactEmail}`} className={`font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}>
              {settings.contactEmail}
            </a>
          </p>
        ) : null}
      </main>
      <PortalFooter locale={locale} contactEmail={settings.contactEmail} />
    </>
  );
}
