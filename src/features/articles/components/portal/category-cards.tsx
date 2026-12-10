import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { FOCUS_RING } from "@/shared/components/ui";
import { categoryPath } from "../../_internal/paths";
import { articleCount } from "../../_internal/portal-view";
import type { PublicCategory } from "../../_internal/types";

/** The category cards of the Portal home. The badge is staff's short text, else the first letter of the name. */
export function CategoryCards({ locale, categories }: { locale: Locale; categories: PublicCategory[] }) {
  if (categories.length === 0) return <p className="mt-6 text-ink-2">{translate(locale, "portal.noCategories")}</p>;
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {categories.map((category) => (
        <li key={category.id} className="flex">
          <Link
            href={categoryPath(locale, category.slug)}
            className={`group flex w-full flex-col rounded-[16px] border border-line bg-surface p-5 sm:p-6 shadow-[var(--shadow-float)] transition hover:-translate-y-0.5 hover:border-[color-mix(in_srgb,var(--brand)_45%,var(--isl-line))] ${FOCUS_RING}`}
          >
            <span
              aria-hidden
              className="grid h-11 min-w-11 place-items-center self-start rounded-[12px] bg-[color-mix(in_srgb,var(--brand)_14%,transparent)] px-2 text-[15px] font-bold text-brand-ink"
            >
              {category.icon ?? Array.from(category.name)[0]}
            </span>
            <h3 className="mt-4 text-[17px] font-bold text-ink">{category.name}</h3>
            {category.description ? <p className="mt-1 line-clamp-2 text-[14px] text-ink-2">{category.description}</p> : null}
            <span className="mt-auto flex items-center justify-between gap-3 pt-5">
              <span className="text-[13px] text-ink-muted">{articleCount(locale, category.articleCount)}</span>
              <span
                aria-hidden
                className="grid size-8 place-items-center rounded-full bg-soft text-ink-2 transition group-hover:bg-brand-deep group-hover:text-on-brand"
              >
                <ArrowRight className="size-4" />
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
