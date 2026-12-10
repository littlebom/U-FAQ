import { notFound } from "next/navigation";
import { Clock, Mail, MessageCircleQuestion, TrendingUp } from "lucide-react";
import { ArticleRows, CategoryNav, CategoryStrip, listPublicArticles, listPublicCategories } from "@/features/articles/server";
import { getSettings } from "@/features/settings/server";
import { PortalFooter } from "@/shared/components/portal-footer";
import { PortalHeader } from "@/shared/components/portal-header";
import { SearchBox } from "@/shared/components/search-box";
import { BTN_SECONDARY } from "@/shared/components/ui";
import { isLocale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";

// The page reads the database: without this line Next prerenders /th and /en at build time (plan decision 10).
export const dynamic = "force-dynamic";

const CARD = "rounded-[16px] border border-line bg-surface p-6 shadow-[var(--shadow-float)]";

/** The Portal home (spec §9): the category menu beside a large search box, the most read and the recently updated articles. */
export default async function PortalHome({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = makeT(locale);
  const settings = await getSettings();
  const [categories, popular, recent] = await Promise.all([
    listPublicCategories(locale),
    listPublicArticles({ locale, orderBy: "views", limit: 8 }),
    listPublicArticles({ locale, orderBy: "updated", limit: 5 }),
  ]);
  const articles = categories.reduce((sum, category) => sum + category.articleCount, 0);
  const number = new Intl.NumberFormat(locale === "th" ? "th-TH" : "en-GB");
  const summary = t("portal.home.summary", {
    categories: number.format(categories.length),
    articles: number.format(articles),
  });

  return (
    <div className="min-h-screen bg-[var(--isl-page)] bg-[image:var(--isl-page-glow)] bg-no-repeat">
      <PortalHeader locale={locale} />
      <main className="mx-auto w-[calc(100%-24px)] max-w-[1296px] pb-16 lg:w-[calc(100%-96px)]">
        <section className="flex flex-col items-center px-2 pb-4 pt-14 text-center lg:pt-20">
          <h1 className="text-[30px] font-bold leading-tight text-ink lg:text-[44px]">{t("portal.home.title")}</h1>
          <p className="mt-3 text-[16px] text-ink-2 lg:text-[17px]">{t("site.tagline")}</p>
          <SearchBox locale={locale} hero className="mt-8" />
        </section>
        <div className="mt-8 lg:hidden">
          <CategoryStrip locale={locale} categories={categories} />
        </div>
        {categories.length === 0 ? <p className="mt-10 text-center text-ink-2">{t("portal.noCategories")}</p> : null}

        {/* The category menu starts on the row of the most read articles, below the search. */}
        <div className="mt-12 grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
          {categories.length > 0 ? (
            <div className="hidden self-stretch lg:block">
              <CategoryNav locale={locale} categories={categories} summary={summary} />
            </div>
          ) : null}
          <div className={`min-w-0 ${categories.length === 0 ? "lg:col-span-2" : ""}`}>
            {popular.length > 0 ? (
              <div className="grid items-start gap-6 xl:grid-cols-[7fr_5fr]">
                <section className={CARD} aria-labelledby="home-popular">
                  <h2 id="home-popular" className="mb-4 flex items-center gap-2.5 text-[19px] font-bold text-ink">
                    <TrendingUp aria-hidden className="size-5 text-ink-2" />
                    {t("portal.popular")}
                  </h2>
                  <ArticleRows locale={locale} items={popular} ranked />
                </section>
                <section className={CARD} aria-labelledby="home-recent">
                  <h2 id="home-recent" className="mb-4 flex items-center gap-2.5 text-[19px] font-bold text-ink">
                    <Clock aria-hidden className="size-5 text-ink-2" />
                    {t("portal.recent")}
                  </h2>
                  <ArticleRows locale={locale} items={recent} showDate />
                </section>
              </div>
            ) : null}

            {settings.contactEmail ? (
              <section
                aria-labelledby="home-help"
                data-testid="portal-help"
                className={`${popular.length > 0 ? "mt-6" : ""} flex flex-col gap-5 rounded-[16px] border border-line bg-[color-mix(in_srgb,var(--brand)_8%,var(--isl-surface))] p-6 sm:flex-row sm:items-center sm:justify-between`}
              >
                <div className="flex items-start gap-4">
                  <span
                    aria-hidden
                    className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-surface text-ink shadow-[var(--shadow-float)]"
                  >
                    <MessageCircleQuestion className="size-6" />
                  </span>
                  <div>
                    <h2 id="home-help" className="text-[19px] font-bold text-ink">
                      {t("portal.help.title")}
                    </h2>
                    <p className="mt-1 text-[14.5px] [overflow-wrap:anywhere] text-ink-2">
                      {t("portal.help.body", { email: settings.contactEmail })}
                    </p>
                  </div>
                </div>
                <a href={`mailto:${settings.contactEmail}`} className={`${BTN_SECONDARY} shrink-0`}>
                  <Mail aria-hidden className="size-4" />
                  {t("portal.help.action")}
                </a>
              </section>
            ) : null}
          </div>
        </div>
      </main>
      {/* The help band above already gives the address: the strip below keeps only the policy link. */}
      <PortalFooter locale={locale} contactEmail={null} />
    </div>
  );
}
