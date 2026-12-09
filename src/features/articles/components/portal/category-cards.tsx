import Link from "next/link";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { categoryPath } from "../../_internal/paths";
import { articleCount } from "../../_internal/portal-view";
import type { PublicCategory } from "../../_internal/types";

/** The category cards of the Portal home (Liyon .help-cats). The icon is staff's short text, else the first letter of the name. */
export function CategoryCards({ locale, categories }: { locale: Locale; categories: PublicCategory[] }) {
  if (categories.length === 0) return <p className="mt-6 text-ink-2">{translate(locale, "portal.noCategories")}</p>;
  return (
    <ul className="help-cats">
      {categories.map((category) => (
        <li key={category.id} className="contents">
          <Link href={categoryPath(locale, category.slug)} className="hcat glass">
            <span className="ic" aria-hidden>
              {category.icon ?? Array.from(category.name)[0]}
            </span>
            <h3>{category.name}</h3>
            {category.description ? <p>{category.description}</p> : null}
            <span className="n">{articleCount(locale, category.articleCount)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
