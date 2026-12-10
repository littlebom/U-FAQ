import { notFound } from "next/navigation";
import { Clock } from "lucide-react";
import { ArticleRows, CategoryPills, FaqCard, GuideCard, listPublicArticles, listPublicCategories } from "@/features/articles/server";
import { getSettings } from "@/features/settings/server";
import { HelpCard } from "@/shared/components/help-card";
import { PORTAL_COLUMNS, PortalShell } from "@/shared/components/portal-shell";
import { SearchBox } from "@/shared/components/search-box";
import { PORTAL_CARD } from "@/shared/components/ui";
import { isLocale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";

// The page reads the database: without this line Next prerenders /th and /en at build time (plan decision 10).
export const dynamic = "force-dynamic";

/** The Portal home (spec §9): search and categories, then the most read questions with their short answers in place. */
export default async function PortalHome({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = makeT(locale);
  const [settings, categories, questions, guides, recent] = await Promise.all([
    getSettings(),
    listPublicCategories(locale),
    listPublicArticles({ locale, type: "FAQ", orderBy: "views", limit: 8 }),
    listPublicArticles({ locale, type: "GUIDE", orderBy: "views", limit: 3 }),
    listPublicArticles({ locale, orderBy: "updated", limit: 3 }),
  ]);

  return (
    <PortalShell locale={locale}>
      <h1 className="text-display font-bold leading-[1.5] text-ink">{t("portal.home.title")}</h1>
      <p className="mt-1 text-reading text-ink-2">{t("site.tagline")}</p>
      <SearchBox locale={locale} className="mt-5" />
      <div className="mt-5">
        <CategoryPills locale={locale} categories={categories} />
      </div>

      <div className={`mt-9 ${PORTAL_COLUMNS}`}>
        <div className="flex min-w-0 flex-col gap-4 lg:gap-5">
          {questions.length > 0 ? <FaqCard locale={locale} items={questions} /> : null}
          {questions.length === 0 && guides.length > 0 ? <GuideCard locale={locale} items={guides} /> : null}
          {recent.length === 0 ? <p className="text-body text-ink-2">{t("portal.home.empty")}</p> : null}
        </div>
        <div className="flex min-w-0 flex-col gap-4 lg:gap-5">
          {questions.length > 0 && guides.length > 0 ? <GuideCard locale={locale} items={guides} /> : null}
          {recent.length > 0 ? (
            <section className={`${PORTAL_CARD} p-4 pb-2 sm:p-[22px] sm:pb-3`} aria-labelledby="home-recent">
              <h2 id="home-recent" className="mb-2.5 flex items-center gap-2.5 text-card font-bold text-ink">
                <Clock aria-hidden className="size-[18px]" />
                {t("portal.recent")}
              </h2>
              <ArticleRows locale={locale} items={recent} showDate />
            </section>
          ) : null}
          <HelpCard locale={locale} contactEmail={settings.contactEmail} />
        </div>
      </div>
    </PortalShell>
  );
}
