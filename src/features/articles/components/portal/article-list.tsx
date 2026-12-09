import Link from "next/link";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { articlePath } from "../../_internal/paths";
import type { PublicArticleLink } from "../../_internal/types";

/** A list of article links. In /en, an article shown with its Thai text carries a small "In Thai" badge. */
export function ArticleList({ locale, items }: { locale: Locale; items: PublicArticleLink[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {items.map((item) => (
        <li key={item.id}>
          <Link href={articlePath(locale, item.slug)} className="glass flex flex-col gap-1 rounded-[14px] px-5 py-4 hover:bg-[var(--glass-hover)]">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-ink" lang={item.contentLocale}>
                {item.title}
              </span>
              {item.contentLocale !== locale ? <span className="st info">{translate(locale, "portal.thaiBadge")}</span> : null}
            </span>
            {item.excerpt ? (
              <span className="text-[14px] text-ink-2" lang={item.contentLocale}>
                {item.excerpt}
              </span>
            ) : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}
