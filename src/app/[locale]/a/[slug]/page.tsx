import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import {
  ArticleRows,
  articlePath,
  categoryPath,
  decodeSlug,
  getPublicArticle,
  hreflangPaths,
  listPublicArticles,
  recordArticleView,
  TocNav,
} from "@/features/articles/server";
import { getSettings, siteNameOf } from "@/features/settings/server";
import { Breadcrumb } from "@/shared/components/breadcrumb";
import { HelpCard } from "@/shared/components/help-card";
import { PortalShell } from "@/shared/components/portal-shell";
import { LINK, PORTAL_CARD } from "@/shared/components/ui";
import { isLocale, type Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; slug: string }> };

// One read for generateMetadata and the page.
const loadArticle = cache((locale: Locale, slug: string) => getPublicArticle(locale, slug));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const result = await loadArticle(locale, decodeSlug(slug));
  if (result.kind !== "found") return {};
  const { article } = result;
  const languages = hreflangPaths(article.alternates);
  return {
    title: `${article.title} | ${siteNameOf(await getSettings(), locale)}`,
    description: article.excerpt ?? undefined,
    // The canonical address is in the language of the text: /en showing Thai text points to the Thai page.
    alternates: { canonical: articlePath(article.contentLocale, article.slug), ...(languages ? { languages } : {}) },
  };
}

/**
 * One published article. A slug of the other language redirects to this language's address, which is how the language
 * switch reaches the translation; without a published English translation, /en shows the Thai text with a notice.
 */
export default async function ArticlePage({ params }: Props) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const result = await loadArticle(locale, decodeSlug(slug));
  if (result.kind === "redirect") redirect(articlePath(locale, result.slug));
  if (result.kind !== "found") notFound();

  const { article } = result;
  const t = makeT(locale);
  const settings = await getSettings();
  const [related] = await Promise.all([
    article.categoryId ? listPublicArticles({ locale, categoryId: article.categoryId, excludeId: article.id, limit: 4 }) : [],
    recordArticleView(article.id),
  ]);
  const updated = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", { dateStyle: "medium", timeZone: "Asia/Bangkok" }).format(
    new Date(article.updatedAt),
  );

  return (
    <PortalShell locale={locale}>
      {article.category ? (
        <>
          {/* A phone shows only the way back to the category. */}
          <Link
            href={categoryPath(locale, article.category.slug)}
            className={`-mt-3 inline-flex min-h-11 items-center gap-1 text-body sm:hidden ${LINK}`}
          >
            <ChevronLeft aria-hidden className="size-4" />
            {article.category.name}
          </Link>
          <Breadcrumb
            locale={locale}
            className="max-sm:hidden"
            items={[{ label: article.category.name, href: categoryPath(locale, article.category.slug) }]}
          />
        </>
      ) : (
        <Link href={`/${locale}`} className={`inline-flex items-center gap-1 text-body ${LINK}`}>
          <ChevronLeft aria-hidden className="size-4" />
          {t("portal.back.home")}
        </Link>
      )}

      <p className="mt-1 sm:mt-4">
        <span className="inline-block rounded-full bg-soft px-2.5 py-0.5 text-tag font-semibold text-ink-2">
          {t(`portal.kind.${article.type}`)}
        </span>
      </p>
      <h1 lang={article.contentLocale} className="mt-2 max-w-[860px] text-title font-bold leading-[1.5] text-ink [overflow-wrap:anywhere]">
        {article.title}
      </h1>
      <p className="mt-1.5 text-note text-ink-muted">{t("portal.updated", { date: updated })}</p>

      {article.contentLocale !== locale ? (
        <p
          role="note"
          className="mt-5 max-w-[720px] rounded-[12px] bg-soft px-4 py-3 text-body font-semibold text-ink-2"
          data-testid="translation-notice"
        >
          {t("portal.thaiOnly")}
        </p>
      ) : null}

      <div className="mt-5 grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:mt-7 lg:grid-cols-[minmax(0,1fr)_424px] lg:gap-8">
        {article.toc.length > 0 ? (
          // A phone shows the contents folded before the text; the desktop shows them in the right column.
          <div className="lg:hidden">
            <TocNav
              folded={t(article.toc.length === 1 ? "portal.tocCountOne" : "portal.tocCount", { count: article.toc.length })}
              title={t("portal.toc")}
              items={article.toc}
              contentLocale={article.contentLocale}
              headingId="toc-title-phone"
            />
          </div>
        ) : null}
        {/* The HTML comes from prepareArticle: sanitized again on the way out (spec §10). */}
        <article
          className="article-content portal-article min-w-0 max-w-[720px] lg:col-start-1 lg:row-start-1"
          lang={article.contentLocale}
          data-testid="article-body"
          dangerouslySetInnerHTML={{ __html: article.html }}
        />

        <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-[112px] lg:col-start-2 lg:row-start-1 lg:max-h-[calc(100dvh-136px)] lg:gap-5 lg:-m-1 lg:overflow-y-auto lg:p-1">
          {article.toc.length > 0 ? (
            <div className="hidden shrink-0 lg:block">
              <TocNav title={t("portal.toc")} items={article.toc} contentLocale={article.contentLocale} />
            </div>
          ) : null}
          {related.length > 0 ? (
            <section aria-labelledby="related-title" className={`shrink-0 ${PORTAL_CARD} p-4 pb-2 sm:p-[22px] sm:pb-3`}>
              <div className="mb-2.5 flex items-baseline justify-between gap-3">
                <h2 id="related-title" className="text-card font-bold text-ink">
                  {t("portal.related")}
                </h2>
                {article.category ? (
                  <Link href={categoryPath(locale, article.category.slug)} className={`shrink-0 text-body ${LINK}`}>
                    {t("portal.seeCategory")}
                  </Link>
                ) : null}
              </div>
              <ArticleRows locale={locale} items={related} />
            </section>
          ) : null}
          <div className="shrink-0">
            <HelpCard locale={locale} contactEmail={settings.contactEmail} />
          </div>
        </aside>
      </div>
    </PortalShell>
  );
}
