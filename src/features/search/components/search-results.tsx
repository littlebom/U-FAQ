import Link from "next/link";
import { articlePath } from "@/features/articles/server";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import type { SearchHit } from "../_internal/types";

/** Search results as article links with category and snippet. In /en, a result in Thai carries the "In Thai" badge. */
export function SearchResults({ locale, hits }: { locale: Locale; hits: SearchHit[] }) {
  return (
    <ol className="flex flex-col gap-3">
      {hits.map((hit) => (
        <li key={hit.id}>
          <Link href={articlePath(locale, hit.slug)} className="glass flex flex-col gap-1 rounded-[14px] px-5 py-4 hover:bg-[var(--glass-hover)]">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-ink" lang={hit.contentLocale}>
                {hit.title}
              </span>
              {hit.contentLocale !== locale ? <span className="st info">{translate(locale, "portal.thaiBadge")}</span> : null}
              {hit.category ? <span className="text-[13px] text-ink-2">{hit.category.name}</span> : null}
            </span>
            {hit.snippet ? (
              <span className="text-[14px] text-ink-2" lang={hit.contentLocale}>
                {hit.snippet}
              </span>
            ) : null}
          </Link>
        </li>
      ))}
    </ol>
  );
}
