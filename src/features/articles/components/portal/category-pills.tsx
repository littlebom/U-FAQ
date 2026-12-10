import Link from "next/link";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { FOCUS_RING, LINK } from "@/shared/components/ui";
import { categoryPath } from "../../_internal/paths";
import { articleCount } from "../../_internal/portal-view";
import type { PublicCategory } from "../../_internal/types";

/** More categories than this fold behind "See all". */
const SHOWN = 8;

/** The categories as a row of pills that wraps. `currentSlug` marks the category being read. */
export function CategoryPills({ locale, categories, currentSlug }: { locale: Locale; categories: PublicCategory[]; currentSlug?: string }) {
  if (categories.length === 0) return null;
  const label = translate(locale, "portal.categories");
  // The category being read is always among the pills shown: it takes the last place when it would be folded away.
  const at = categories.findIndex((category) => category.slug === currentSlug);
  const ordered =
    at < SHOWN
      ? categories
      : [...categories.slice(0, SHOWN - 1), categories[at], ...categories.slice(SHOWN - 1).filter((_, i) => i !== at - SHOWN + 1)];
  const rest = ordered.slice(SHOWN);

  const pill = (category: PublicCategory) => {
    const current = category.slug === currentSlug;
    return (
      <li key={category.id} className="max-w-full">
        <Link
          href={categoryPath(locale, category.slug)}
          aria-current={current ? "page" : undefined}
          className={`flex min-h-11 items-center gap-2 rounded-full border py-1 pl-4 pr-1.5 text-body font-semibold lg:min-h-9 lg:pl-3.5 ${
            current ? "border-transparent bg-brand-deep text-on-brand" : "border-line bg-surface text-ink hover:bg-soft"
          } ${FOCUS_RING}`}
        >
          <span className="min-w-0 [overflow-wrap:anywhere]">{category.name}</span>
          <span
            className={`grid h-6 min-w-6 shrink-0 place-items-center rounded-full px-1.5 text-tag font-bold ${current ? "bg-white/20 text-on-brand" : "bg-[var(--rose)] text-brand-ink"}`}
          >
            <span aria-hidden>{category.articleCount}</span>
            <span className="sr-only">{articleCount(locale, category.articleCount)}</span>
          </span>
        </Link>
      </li>
    );
  };

  return (
    // `relative` keeps the sr-only counts (absolutely positioned) inside the row.
    <nav aria-label={label} className="relative" data-testid="category-pills">
      <ul className="flex flex-wrap items-center gap-2">
        <li aria-hidden className="mr-1 text-body text-ink-muted">
          {label}
        </li>
        {ordered.slice(0, SHOWN).map(pill)}
      </ul>
      {rest.length > 0 ? (
        <details className="mt-2">
          <summary
            className={`inline-flex min-h-11 cursor-pointer list-none items-center text-body lg:min-h-9 [&::-webkit-details-marker]:hidden ${LINK}`}
          >
            {translate(locale, "portal.allCategories", { count: categories.length })}
          </summary>
          <ul className="mt-1 flex flex-wrap gap-2">{rest.map(pill)}</ul>
        </details>
      ) : null}
    </nav>
  );
}
