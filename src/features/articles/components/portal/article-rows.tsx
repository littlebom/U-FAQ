import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { FOCUS_RING } from "@/shared/components/ui";
import { articlePath } from "../../_internal/paths";
import type { PublicArticleLink } from "../../_internal/types";

const DATE_TAG: Record<Locale, string> = { th: "th-TH", en: "en-GB" };

/**
 * A compact list of article links inside a card: one row each with the title and, with `showDate`, the date of the
 * last edit under it (otherwise an arrow at the end).
 */
export function ArticleRows({ locale, items, showDate = false }: { locale: Locale; items: PublicArticleLink[]; showDate?: boolean }) {
  const date = new Intl.DateTimeFormat(DATE_TAG[locale], { dateStyle: "medium", timeZone: "Asia/Bangkok" });
  return (
    <ul className="divide-y divide-line border-t border-line">
      {items.map((item) => (
        <li key={item.id}>
          <Link
            href={articlePath(locale, item.slug)}
            className={`group -mx-2 flex items-center gap-4 rounded-[10px] px-2 py-3.5 hover:bg-soft ${FOCUS_RING}`}
          >
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-body font-semibold text-ink group-hover:text-brand-ink" lang={item.contentLocale}>
                  {item.title}
                </span>
                {item.contentLocale !== locale ? <span className="st info">{translate(locale, "portal.thaiBadge")}</span> : null}
              </span>
              {showDate ? <span className="text-note text-ink-muted">{date.format(new Date(item.updatedAt))}</span> : null}
            </span>
            {showDate ? null : <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-2" />}
          </Link>
        </li>
      ))}
    </ul>
  );
}
