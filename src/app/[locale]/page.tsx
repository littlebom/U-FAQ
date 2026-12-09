import { notFound } from "next/navigation";
import { ArticleList, CategoryCards, listPublicArticles, listPublicCategories } from "@/features/articles/server";
import { PortalHeader } from "@/shared/components/portal-header";
import { isLocale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";

// The page reads the database: without this line Next prerenders /th and /en at build time (plan decision 10).
export const dynamic = "force-dynamic";

/** The Portal home: the categories and the most read articles. The search box comes with plan 1D. */
export default async function PortalHome({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = makeT(locale);
  const [categories, popular] = await Promise.all([
    listPublicCategories(locale),
    listPublicArticles({ locale, orderBy: "views", limit: 8 }),
  ]);

  return (
    <>
      <PortalHeader locale={locale} />
      <main className="page pb-16">
        <div className="page-head">
          <div className="head-row">
            <h1>{t("site.name")}</h1>
            <p className="sec-sub">{t("site.tagline")}</p>
          </div>
        </div>

        <section className="faq" aria-labelledby="home-categories">
          <h2 id="home-categories">{t("portal.categories")}</h2>
          <CategoryCards locale={locale} categories={categories} />
        </section>

        {popular.length > 0 ? (
          <section className="faq" aria-labelledby="home-popular">
            <h2 id="home-popular">{t("portal.popular")}</h2>
            <ArticleList locale={locale} items={popular} />
          </section>
        ) : null}
      </main>
    </>
  );
}
