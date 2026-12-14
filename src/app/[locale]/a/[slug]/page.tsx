import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BookOpen, CalendarClock, ChevronLeft, ChevronRight, CircleHelp } from "lucide-react";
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
import { AskEntry } from "@/features/questions/server";
import { getSettings, siteNameOf } from "@/features/settings/server";
import { PortalFooter } from "@/shared/components/portal-footer";
import { PortalHeader } from "@/shared/components/portal-header";
import { FOCUS_RING } from "@/shared/components/ui";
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
    article.categoryId ? listPublicArticles({ locale, categoryId: article.categoryId, excludeId: article.id, limit: 5 }) : [],
    recordArticleView(article.id),
  ]);
  const updated = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", { dateStyle: "medium", timeZone: "Asia/Bangkok" }).format(
    new Date(article.updatedAt),
  );
  const crumb = `rounded-[6px] hover:text-ink hover:underline ${FOCUS_RING}`;
  const hasAside = article.toc.length > 0 || related.length > 0;

  return (
    <div className="min-h-screen bg-[var(--isl-page)] bg-[image:var(--isl-page-glow)] bg-no-repeat">
      <PortalHeader locale={locale} />
      <main className="mx-auto w-[calc(100%-24px)] max-w-[1172px] pb-16 pt-8 lg:w-[calc(100%-96px)] lg:pt-10">
        <nav aria-label={t("portal.breadcrumb")} className="text-body text-ink-2">
          {article.category ? (
            <>
              {/* A phone shows only the way back to the category. */}
              <Link href={categoryPath(locale, article.category.slug)} className={`inline-flex items-center gap-1 font-semibold text-brand-ink sm:hidden ${crumb}`}>
                <ChevronLeft aria-hidden className="size-4" />
                {article.category.name}
              </Link>
              <ol className="hidden items-center gap-2 sm:flex">
                <li>
                  <Link href={`/${locale}`} className={crumb}>
                    {t("portal.home")}
                  </Link>
                </li>
                <li aria-hidden>
                  <ChevronRight className="size-4" />
                </li>
                <li>
                  <Link href={categoryPath(locale, article.category.slug)} className={`font-semibold text-brand-ink ${crumb}`}>
                    {article.category.name}
                  </Link>
                </li>
              </ol>
            </>
          ) : (
            <Link href={`/${locale}`} className={`inline-flex items-center gap-1 font-semibold text-brand-ink ${crumb}`}>
              <ChevronLeft aria-hidden className="size-4" />
              {t("portal.back.home")}
            </Link>
          )}
        </nav>

        <div className="mt-6 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--brand)_12%,transparent)] px-3 py-1 text-note font-semibold text-brand-ink">
            {article.type === "GUIDE" ? <BookOpen aria-hidden className="size-3.5" /> : <CircleHelp aria-hidden className="size-3.5" />}
            {t(`portal.kind.${article.type}`)}
          </span>
          {article.category ? (
            <span className="rounded-full border border-line bg-surface px-3 py-1 text-note font-semibold text-ink-2">{article.category.name}</span>
          ) : null}
        </div>
        <h1 lang={article.contentLocale} className="mt-4 text-title font-bold leading-snug text-ink">
          {article.title}
        </h1>
        <p className="mt-3 flex items-center gap-1.5 text-body text-ink-muted">
          <CalendarClock aria-hidden className="size-4" />
          {t("portal.updated", { date: updated })}
        </p>

        {article.contentLocale !== locale ? (
          <p role="note" className="mt-6 rounded-[12px] bg-soft px-4 py-3 text-body font-semibold text-ink-2" data-testid="translation-notice">
            {t("portal.thaiOnly")}
          </p>
        ) : null}

        <div className={`mt-6 grid items-start gap-6 lg:gap-8 ${hasAside ? "lg:grid-cols-[minmax(0,800px)_340px]" : "max-w-[800px]"}`}>
          {article.toc.length > 0 ? (
            // A phone shows the contents before the text; the desktop shows them in the sticky right column.
            <div className="lg:hidden">
              <TocNav title={t("portal.toc")} items={article.toc} contentLocale={article.contentLocale} headingId="toc-title-phone" />
            </div>
          ) : null}
          <div className="min-w-0 rounded-[16px] border border-line bg-surface px-5 py-6 lg:col-start-1 lg:row-start-1 shadow-[var(--shadow-float)] sm:px-10 sm:py-9">
            {/* The HTML comes from prepareArticle: sanitized again on the way out (spec §10). */}
            <article
              className="article-content portal-article"
              lang={article.contentLocale}
              data-testid="article-body"
              dangerouslySetInnerHTML={{ __html: article.html }}
            />
          </div>

          {hasAside ? (
            <aside className="flex min-w-0 flex-col gap-4 lg:col-start-2 lg:row-start-1 lg:self-stretch">
              {article.toc.length > 0 ? (
                <div className="hidden lg:sticky lg:top-4 lg:block">
                  <TocNav title={t("portal.toc")} items={article.toc} contentLocale={article.contentLocale} />
                </div>
              ) : null}
              {related.length > 0 ? (
                <section
                  aria-labelledby="related-title"
                  className={`rounded-[16px] border border-line bg-surface p-5 shadow-[var(--shadow-float)] ${article.toc.length === 0 ? "lg:sticky lg:top-4" : ""}`}
                >
                  <div className="mb-3 flex items-baseline justify-between gap-3">
                    <h2 id="related-title" className="text-card font-bold text-ink">
                      {t("portal.related")}
                    </h2>
                    {article.category ? (
                      <Link href={categoryPath(locale, article.category.slug)} className={`shrink-0 text-body font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}>
                        {t("portal.seeCategory")}
                      </Link>
                    ) : null}
                  </div>
                  <ArticleRows locale={locale} items={related} detail="none" />
                </section>
              ) : null}
            </aside>
          ) : null}
        </div>
        <AskEntry locale={locale} variant="band" />
      </main>
      <PortalFooter locale={locale} contactEmail={settings.contactEmail} />
    </div>
  );
}
