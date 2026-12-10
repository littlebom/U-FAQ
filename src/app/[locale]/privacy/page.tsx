import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSettings, preparePolicy, siteNameOf } from "@/features/settings/server";
import { Breadcrumb } from "@/shared/components/breadcrumb";
import { PortalShell } from "@/shared/components/portal-shell";
import { LINK } from "@/shared/components/ui";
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
    <PortalShell locale={locale}>
      <Breadcrumb locale={locale} items={[{ label: t("portal.privacy.title") }]} />
      <h1 className="mt-5 text-title font-bold leading-[1.5] text-ink">{t("portal.privacy.title")}</h1>

      <div className="mt-5 max-w-[720px]">
        {policy && policy.contentLocale !== locale ? (
          <p role="note" className="mb-6 rounded-[12px] bg-soft px-4 py-3 text-body font-semibold text-ink-2" data-testid="policy-notice">
            {t("portal.privacy.thaiOnly")}
          </p>
        ) : null}

        {policy ? (
          // The HTML comes from preparePolicy: sanitized again on the way out (spec §10).
          <article
            className="article-content portal-article min-w-0"
            lang={policy.contentLocale}
            data-testid="policy-body"
            dangerouslySetInnerHTML={{ __html: policy.html }}
          />
        ) : (
          <p className="text-body text-ink-2" data-testid="policy-empty">
            {t("portal.privacy.empty")}
          </p>
        )}

        {settings.contactEmail ? (
          <p className="mt-9 border-t border-line pt-5 text-body text-ink-2" data-testid="policy-contact">
            {t("portal.privacy.contact")}{" "}
            <a href={`mailto:${settings.contactEmail}`} className={`[overflow-wrap:anywhere] ${LINK}`}>
              {settings.contactEmail}
            </a>
          </p>
        ) : null}
      </div>
    </PortalShell>
  );
}
