import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ArticleList, categoryPath, decodeSlug, getPublicCategory, groupByType, listPublicArticles } from "@/features/articles/server";
import { getSettings, siteNameOf } from "@/features/settings/server";
import { PortalFooter } from "@/shared/components/portal-footer";
import { PortalHeader } from "@/shared/components/portal-header";
import { isLocale, type Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; slug: string }> };

// One read for generateMetadata and the page.
const loadCategory = cache((locale: Locale, slug: string) => getPublicCategory(locale, slug));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const category = await loadCategory(locale, decodeSlug(slug));
  if (!category) return {};
  return {
    title: `${category.name} | ${siteNameOf(await getSettings(), locale)}`,
    description: category.description ?? undefined,
    alternates: {
      canonical: categoryPath(locale, category.slug),
      languages: { th: categoryPath("th", category.slug), en: categoryPath("en", category.slug), "x-default": categoryPath("th", category.slug) },
    },
  };
}

/** One category: its published articles, FAQ first and then guides. A missing or hidden category answers 404. */
export default async function CategoryPage({ params }: Props) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const category = await loadCategory(locale, decodeSlug(slug));
  if (!category) notFound();

  const t = makeT(locale);
  const settings = await getSettings();
  const groups = groupByType(await listPublicArticles({ locale, categoryId: category.id }));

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
            <h1>{category.name}</h1>
            {category.description ? <p className="sec-sub">{category.description}</p> : null}
          </div>
        </div>

        {groups.length === 0 ? <p className="mt-8 text-ink-2">{t("portal.empty")}</p> : null}
        {groups.map((group) => (
          <section key={group.type} className="faq" aria-labelledby={`group-${group.type}`}>
            <h2 id={`group-${group.type}`}>{t(`portal.type.${group.type}`)}</h2>
            <ArticleList locale={locale} items={group.items} />
          </section>
        ))}
      </main>
      <PortalFooter locale={locale} contactEmail={settings.contactEmail} />
    </>
  );
}
