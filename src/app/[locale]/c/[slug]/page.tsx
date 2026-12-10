import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookOpen, ChevronRight, CircleHelp } from "lucide-react";
import {
  ArticleRows,
  CategoryNav,
  CategoryStrip,
  categoryPath,
  decodeSlug,
  getPublicCategory,
  groupByType,
  listPublicArticles,
  listPublicCategories,
} from "@/features/articles/server";
import { getSettings, siteNameOf } from "@/features/settings/server";
import { PortalFooter } from "@/shared/components/portal-footer";
import { PortalHeader } from "@/shared/components/portal-header";
import { FOCUS_RING } from "@/shared/components/ui";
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

  return (
    <div className="min-h-screen bg-[var(--isl-page)] bg-[image:var(--isl-page-glow)] bg-no-repeat">
      <PortalHeader locale={locale} />
      <main className="mx-auto grid w-[calc(100%-24px)] max-w-[1296px] grid-cols-[minmax(0,1fr)] items-start gap-8 pb-16 pt-6 lg:w-[calc(100%-96px)] lg:grid-cols-[260px_minmax(0,1fr)] lg:pt-8">
        <div className="hidden self-stretch lg:block">
          <CategoryNav locale={locale} categories={categories} currentSlug={category.slug} />
        </div>
        <div className="min-w-0">
          <nav aria-label={t("portal.breadcrumb")} className="text-[14px] text-ink-2">
            <ol className="flex items-center gap-2">
              <li>
                <Link href={`/${locale}`} className={`rounded-[6px] hover:text-ink hover:underline ${FOCUS_RING}`}>
                  {t("portal.home")}
                </Link>
              </li>
              <li aria-hidden>
                <ChevronRight className="size-4" />
              </li>
              <li aria-current="page" className="font-semibold text-ink">
                {category.name}
              </li>
            </ol>
          </nav>
          <h1 className="mt-4 text-[26px] font-bold leading-snug text-ink lg:text-[36px]">{category.name}</h1>
          {category.description ? <p className="mt-2 max-w-[720px] text-[16px] text-ink-2">{category.description}</p> : null}
          <div className="mt-6 lg:hidden">
            <CategoryStrip locale={locale} categories={categories} currentSlug={category.slug} />
          </div>

          {groups.length === 0 ? <p className="mt-8 text-ink-2">{t("portal.empty")}</p> : null}
          {groups.map((group) => (
            <section
              key={group.type}
              aria-labelledby={`group-${group.type}`}
              className="mt-6 rounded-[16px] border border-line bg-surface p-6 shadow-[var(--shadow-float)]"
            >
              <h2 id={`group-${group.type}`} className="mb-4 flex items-center gap-2.5 text-[19px] font-bold text-ink">
                {group.type === "GUIDE" ? (
                  <BookOpen aria-hidden className="size-5 text-ink-2" />
                ) : (
                  <CircleHelp aria-hidden className="size-5 text-ink-2" />
                )}
                {t(`portal.type.${group.type}`)}
              </h2>
              <ArticleRows locale={locale} items={group.items} detail="excerpt" />
            </section>
          ))}
        </div>
      </main>
      <PortalFooter locale={locale} contactEmail={settings.contactEmail} />
    </div>
  );
}
