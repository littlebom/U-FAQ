import { notFound } from "next/navigation";
import { Clock, Mail, MessageCircleQuestion, TrendingUp } from "lucide-react";
import { ArticleRows, CategoryCards, listPublicArticles, listPublicCategories } from "@/features/articles/server";
import { AskEntry } from "@/features/questions/server";
import { getQuestionSettings, getSettings } from "@/features/settings/server";
import { PortalFooter } from "@/shared/components/portal-footer";
import { PortalHeader } from "@/shared/components/portal-header";
import { SearchBox } from "@/shared/components/search-box";
import { BTN_SECONDARY } from "@/shared/components/ui";
import { isLocale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";

// The page reads the database: without this line Next prerenders /th and /en at build time (plan decision 10).
export const dynamic = "force-dynamic";

const CARD = "rounded-[16px] border border-line bg-surface p-6 shadow-[var(--shadow-float)]";

/** The Portal home (spec §9): a large search box, the categories, the most read and the recently updated articles. */
export default async function PortalHome({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = makeT(locale);
  const settings = await getSettings();
  const askOpen = (await getQuestionSettings()).questionMode !== "CLOSED";
  const [categories, popular, recent] = await Promise.all([
    listPublicCategories(locale),
    listPublicArticles({ locale, orderBy: "views", limit: 8 }),
    listPublicArticles({ locale, orderBy: "updated", limit: 5 }),
  ]);
  const articles = categories.reduce((sum, category) => sum + category.articleCount, 0);
  const number = new Intl.NumberFormat(locale === "th" ? "th-TH" : "en-GB");

  return (
    <div className="min-h-screen bg-[var(--isl-page)] bg-[image:var(--isl-page-glow)] bg-no-repeat">
      <PortalHeader locale={locale} />
      <main className="mx-auto w-[calc(100%-24px)] max-w-[1296px] pb-16 lg:w-[calc(100%-96px)]">
        <section className="flex flex-col items-center px-2 pb-4 pt-14 text-center lg:pt-20">
          <h1 className="text-display font-bold leading-tight text-ink">{t("portal.home.title")}</h1>
          <p className="mt-3 text-reading text-ink-2">{t("site.tagline")}</p>
          <SearchBox locale={locale} hero className="mt-8" />
        </section>

        <section className="mt-14" aria-labelledby="home-categories">
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="home-categories" className="text-section font-bold text-ink">
              {t("portal.categories")}
            </h2>
            {categories.length > 0 ? (
              <p className="text-note text-ink-muted">
                {t("portal.home.summary", { categories: number.format(categories.length), articles: number.format(articles) })}
              </p>
            ) : null}
          </div>
          <CategoryCards locale={locale} categories={categories} />
        </section>

        {popular.length > 0 ? (
          <div className="mt-12 grid items-start gap-6 lg:grid-cols-[7fr_5fr]">
            <section className={CARD} aria-labelledby="home-popular">
              <h2 id="home-popular" className="mb-4 flex items-center gap-2.5 text-card font-bold text-ink">
                <TrendingUp aria-hidden className="size-5 text-ink-2" />
                {t("portal.popular")}
              </h2>
              <ArticleRows locale={locale} items={popular} ranked />
            </section>
            <section className={CARD} aria-labelledby="home-recent">
              <h2 id="home-recent" className="mb-4 flex items-center gap-2.5 text-card font-bold text-ink">
                <Clock aria-hidden className="size-5 text-ink-2" />
                {t("portal.recent")}
              </h2>
              <ArticleRows locale={locale} items={recent} showDate />
            </section>
          </div>
        ) : null}

        {/* One band, never two: while questions are open the ask band replaces the mailto band. */}
        <AskEntry locale={locale} variant="band" />
        {settings.contactEmail && !askOpen ? (
          <section
            aria-labelledby="home-help"
            data-testid="portal-help"
            className="mt-12 flex flex-col gap-5 rounded-[16px] border border-line bg-[color-mix(in_srgb,var(--brand)_8%,var(--isl-surface))] p-6 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-4">
              <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-surface text-ink shadow-[var(--shadow-float)]">
                <MessageCircleQuestion className="size-6" />
              </span>
              <div>
                <h2 id="home-help" className="text-card font-bold text-ink">
                  {t("portal.help.title")}
                </h2>
                <p className="mt-1 text-body [overflow-wrap:anywhere] text-ink-2">{t("portal.help.body", { email: settings.contactEmail })}</p>
              </div>
            </div>
            <a href={`mailto:${settings.contactEmail}`} className={`${BTN_SECONDARY} shrink-0`}>
              <Mail aria-hidden className="size-4" />
              {t("portal.help.action")}
            </a>
          </section>
        ) : null}
      </main>
      {/* The mailto band above gives the address while questions are closed; otherwise the strip below keeps it reachable. */}
      <PortalFooter locale={locale} contactEmail={askOpen ? settings.contactEmail : null} />
    </div>
  );
}
