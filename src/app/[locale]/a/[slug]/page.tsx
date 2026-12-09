import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import {
  ArticleList,
  articlePath,
  categoryPath,
  decodeSlug,
  getPublicArticle,
  hreflangPaths,
  listPublicArticles,
  recordArticleView,
} from "@/features/articles/server";
import { getSettings, siteNameOf } from "@/features/settings/server";
import { PortalFooter } from "@/shared/components/portal-footer";
import { PortalHeader } from "@/shared/components/portal-header";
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
  const updated = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", { dateStyle: "long", timeZone: "Asia/Bangkok" }).format(
    new Date(article.updatedAt),
  );

  return (
    <>
      <PortalHeader locale={locale} />
      <main className="page pb-16">
        <div className="page-head">
          {article.category ? (
            <Link href={categoryPath(locale, article.category.slug)} className="back">
              <ArrowLeft aria-hidden />
              {t("portal.back.category", { name: article.category.name })}
            </Link>
          ) : (
            <Link href={`/${locale}`} className="back">
              <ArrowLeft aria-hidden />
              {t("portal.back.home")}
            </Link>
          )}
          <div className="head-row">
            <h1 lang={article.contentLocale}>{article.title}</h1>
            <p className="sec-sub">{t("portal.updated", { date: updated })}</p>
          </div>
        </div>

        {article.contentLocale !== locale ? (
          <p role="note" className="mt-6 rounded-[12px] bg-soft px-4 py-3 text-[14px] font-semibold text-ink-2" data-testid="translation-notice">
            {t("portal.thaiOnly")}
          </p>
        ) : null}

        <div className={article.toc.length > 0 ? "hart-2col" : "mt-6"}>
          {/* The HTML comes from prepareArticle: sanitized again on the way out (spec §10). */}
          <article
            className="ly-prose article-content min-w-0"
            lang={article.contentLocale}
            data-testid="article-body"
            dangerouslySetInnerHTML={{ __html: article.html }}
          />
          {article.toc.length > 0 ? (
            <nav className="toc glass" aria-labelledby="toc-title">
              <h3 id="toc-title">{t("portal.toc")}</h3>
              {article.toc.map((item) => (
                <a key={item.id} href={`#${item.id}`} lang={article.contentLocale} className={item.level === 3 ? "pl-3" : undefined}>
                  {item.text}
                </a>
              ))}
            </nav>
          ) : null}
        </div>

        {related.length > 0 ? (
          <section className="faq" aria-labelledby="related-title">
            <h2 id="related-title">{t("portal.related")}</h2>
            <ArticleList locale={locale} items={related} />
          </section>
        ) : null}
      </main>
      <PortalFooter locale={locale} contactEmail={settings.contactEmail} />
    </>
  );
}
