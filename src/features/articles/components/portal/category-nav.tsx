import Link from "next/link";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { FOCUS_RING } from "@/shared/components/ui";
import { categoryPath } from "../../_internal/paths";
import { articleCount } from "../../_internal/portal-view";
import type { PublicCategory } from "../../_internal/types";

const badgeOf = (category: PublicCategory) => category.icon ?? Array.from(category.name)[0];

/**
 * The category menu of the Portal home and category pages on wide screens: a sticky card in the left column.
 * Narrow screens get CategoryStrip instead. `currentSlug` marks the category being read.
 */
export function CategoryNav({
  locale,
  categories,
  currentSlug,
  summary,
}: {
  locale: Locale;
  categories: PublicCategory[];
  currentSlug?: string;
  /** a muted line under the card's heading, such as "6 หมวดหมู่ · 48 บทความ" */
  summary?: string;
}) {
  const label = translate(locale, "portal.categories");
  if (categories.length === 0) return null;

  return (
    <nav
      aria-labelledby="category-nav-title"
      data-testid="category-nav"
      className="relative max-h-[calc(100dvh-136px)] overflow-y-auto rounded-[16px] border border-line bg-surface px-3 py-4 shadow-[var(--shadow-float)] lg:sticky lg:top-[112px]"
    >
      <div className="px-2 pb-3">
        <h2 id="category-nav-title" className="text-[17px] font-bold text-ink">
          {label}
        </h2>
        {summary ? <p className="mt-0.5 text-[13px] text-ink-muted">{summary}</p> : null}
      </div>
      <ul className="flex flex-col gap-1">
        {categories.map((category) => {
          const current = category.slug === currentSlug;
          return (
            <li key={category.id}>
              <Link
                href={categoryPath(locale, category.slug)}
                aria-current={current ? "page" : undefined}
                className={`flex items-center gap-3 rounded-[12px] px-2.5 py-2 text-[14.5px] ${
                  current ? "bg-brand-deep font-semibold text-on-brand" : "text-ink hover:bg-soft"
                } ${FOCUS_RING}`}
              >
                <span
                  aria-hidden
                  className={`grid h-8 min-w-8 shrink-0 place-items-center rounded-[9px] px-1 text-[12.5px] font-bold ${
                    current ? "bg-white/20 text-on-brand" : "bg-[color-mix(in_srgb,var(--brand)_14%,transparent)] text-brand-ink"
                  }`}
                >
                  {badgeOf(category)}
                </span>
                <span className="min-w-0 flex-1 leading-snug">{category.name}</span>
                <span className={`shrink-0 text-[12.5px] ${current ? "text-on-brand" : "text-ink-muted"}`}>
                  <span aria-hidden>{category.articleCount}</span>
                  <span className="sr-only">{articleCount(locale, category.articleCount)}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** The category menu on narrow screens: a strip of chips that scrolls sideways. Hidden from `lg` up, where CategoryNav shows. */
export function CategoryStrip({ locale, categories, currentSlug }: { locale: Locale; categories: PublicCategory[]; currentSlug?: string }) {
  if (categories.length === 0) return null;
  return (
    <nav
      aria-label={translate(locale, "portal.categories")}
      className="relative -mx-3 overflow-x-auto px-3 pb-1 lg:hidden"
      data-testid="category-strip"
    >
      <ul className="flex w-max gap-2">
        {categories.map((category) => {
          const current = category.slug === currentSlug;
          return (
            <li key={category.id}>
              <Link
                href={categoryPath(locale, category.slug)}
                aria-current={current ? "page" : undefined}
                className={`flex h-10 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-[14px] font-semibold ${
                  current ? "border-transparent bg-brand-deep text-on-brand" : "border-line bg-surface text-ink-2 hover:text-ink"
                } ${FOCUS_RING}`}
              >
                {category.name}
                <span className={`text-[12.5px] font-normal ${current ? "text-on-brand" : "text-ink-muted"}`}>
                  <span aria-hidden>{category.articleCount}</span>
                  <span className="sr-only">{articleCount(locale, category.articleCount)}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
