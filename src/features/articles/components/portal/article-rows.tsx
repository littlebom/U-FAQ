import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { FOCUS_RING } from "@/shared/components/ui";
import { articlePath } from "../../_internal/paths";
import type { PublicArticleLink } from "../../_internal/types";

const DATE_TAG: Record<Locale, string> = { th: "th-TH", en: "en-GB" };

/**
 * A compact list of article links for the home page cards: one row each with the title and, under it, the category
 * (and the date of the last edit when `showDate`), or the title alone when `titlesOnly`. `ranked` numbers the rows; the list is then an <ol>.
 */
export function ArticleRows({
  locale,
  items,
  ranked = false,
  showDate = false,
  titlesOnly = false,
}: {
  locale: Locale;
  items: PublicArticleLink[];
  ranked?: boolean;
  showDate?: boolean;
  /** only the titles, without the category and date line */
  titlesOnly?: boolean;
}) {
  const List = ranked ? "ol" : "ul";
  const date = new Intl.DateTimeFormat(DATE_TAG[locale], { dateStyle: "medium", timeZone: "Asia/Bangkok" });
  return (
    <List className="divide-y divide-line border-t border-line">
      {items.map((item, index) => {
        const meta = titlesOnly ? "" : [item.category?.name, showDate ? date.format(new Date(item.updatedAt)) : null].filter(Boolean).join(" · ");
        return (
          <li key={item.id}>
            <Link
              href={articlePath(locale, item.slug)}
              className={`group -mx-2 flex items-center gap-4 rounded-[10px] px-2 py-3.5 hover:bg-soft ${FOCUS_RING}`}
            >
              {ranked ? (
                <span aria-hidden className="w-5 shrink-0 text-center text-[14px] font-bold text-brand-ink">
                  {index + 1}
                </span>
              ) : null}
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-ink group-hover:text-brand-ink" lang={item.contentLocale}>
                    {item.title}
                  </span>
                  {item.contentLocale !== locale ? <span className="st info">{translate(locale, "portal.thaiBadge")}</span> : null}
                </span>
                {meta ? <span className="text-[13px] text-ink-muted">{meta}</span> : null}
              </span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-2" />
            </Link>
          </li>
        );
      })}
    </List>
  );
}
