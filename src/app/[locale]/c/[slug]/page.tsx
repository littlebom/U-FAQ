import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  articleCount,
  CategoryPills,
  categoryPath,
  decodeSlug,
  FaqCard,
  getPublicCategory,
  groupByType,
  GuideCard,
  listPublicArticles,
  listPublicCategories,
} from "@/features/articles/server";
import { getSettings, siteNameOf } from "@/features/settings/server";
import { Breadcrumb } from "@/shared/components/breadcrumb";
import { HelpCard } from "@/shared/components/help-card";
import { PORTAL_COLUMNS, PortalShell } from "@/shared/components/portal-shell";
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
      languages: {
        th: categoryPath("th", category.slug),
        en: categoryPath("en", category.slug),
        "x-default": categoryPath("th", category.slug),
      },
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
  const [settings, categories, articles] = await Promise.all([
    getSettings(),
    listPublicCategories(locale),
    listPublicArticles({ locale, categoryId: category.id }),
  ]);
  const groups = groupByType(articles);

  const questions = groups.find((group) => group.type === "FAQ")?.items ?? [];
  const guides = groups.find((group) => group.type === "GUIDE")?.items ?? [];

  return (
    <PortalShell locale={locale}>
      <Breadcrumb locale={locale} items={[{ label: category.name }]} />
      <h1 className="mt-5 text-title font-bold leading-[1.5] text-ink">{category.name}</h1>
      {category.description ? <p className="mt-1 max-w-[720px] text-body text-ink-2">{category.description}</p> : null}
      <p className="mt-2 text-note text-ink-muted">{articleCount(locale, category.articleCount)}</p>
      <div className="mt-4">
        <CategoryPills locale={locale} categories={categories} currentSlug={category.slug} />
      </div>

      <div className={`mt-9 ${PORTAL_COLUMNS}`}>
        {/* Without questions, the guides take the main column. */}
        <div className="min-w-0">
          {articles.length === 0 ? <p className="text-body text-ink-2">{t("portal.empty")}</p> : null}
          {questions.length > 0 ? <FaqCard locale={locale} items={questions} /> : null}
          {questions.length === 0 && guides.length > 0 ? <GuideCard locale={locale} items={guides} /> : null}
        </div>
        <div className="flex min-w-0 flex-col gap-4 lg:gap-5">
          {questions.length > 0 && guides.length > 0 ? <GuideCard locale={locale} items={guides} /> : null}
          <HelpCard locale={locale} contactEmail={settings.contactEmail} />
        </div>
      </div>
    </PortalShell>
  );
}
