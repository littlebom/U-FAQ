import Link from "next/link";
import { articlePath } from "@/features/articles/server";
import { FOCUS_RING, PORTAL_CARD } from "@/shared/components/ui";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { highlightParts } from "../_internal/highlight";
import type { SearchHit } from "../_internal/types";

/** Search results as article links with category and passage. In /en, a result in Thai carries the "In Thai" badge. */
export function SearchResults({ locale, hits, query }: { locale: Locale; hits: SearchHit[]; query: string }) {
  return (
    <ol className={`${PORTAL_CARD} divide-y divide-line px-4 py-1 sm:px-6 sm:py-2`}>
      {hits.map((hit) => (
        <li key={hit.id}>
          <Link href={articlePath(locale, hit.slug)} className={`group flex flex-col gap-0.5 rounded-[10px] py-4 ${FOCUS_RING}`}>
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-card font-semibold text-ink group-hover:text-brand-ink lg:text-body" lang={hit.contentLocale}>
                {hit.title}
              </span>
              {hit.contentLocale !== locale ? <span className="st info">{translate(locale, "portal.thaiBadge")}</span> : null}
            </span>
            {hit.category ? <span className="text-note text-ink-muted">{hit.category.name}</span> : null}
            {hit.snippet ? (
              <span className="line-clamp-2 text-body leading-[1.7] text-ink-2" lang={hit.contentLocale}>
                {highlightParts(hit.snippet, query).map((part, index) =>
                  part.match ? (
                    <mark key={index} className="bg-transparent font-semibold text-ink">
                      {part.text}
                    </mark>
                  ) : (
                    part.text
                  ),
                )}
              </span>
            ) : null}
          </Link>
        </li>
      ))}
    </ol>
  );
}
