import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { LINK, PORTAL_CARD } from "@/shared/components/ui";
import { articlePath } from "../../_internal/paths";
import type { PublicArticleLink } from "../../_internal/types";

/** The guides, each on a soft panel with its excerpt and a link. */
export function GuideCard({ locale, items }: { locale: Locale; items: PublicArticleLink[] }) {
  return (
    <section aria-labelledby="guides-title" className={`${PORTAL_CARD} p-4 sm:p-[22px]`}>
      <h2 id="guides-title" className="mb-3 flex items-center gap-2.5 text-card font-bold text-ink">
        <BookOpen aria-hidden className="size-[18px]" />
        {translate(locale, "portal.type.GUIDE")}
      </h2>
      <ul className="flex flex-col gap-3">
        {items.map((item) => (
          <li key={item.id} className="rounded-[12px] bg-soft p-4">
            <h3 className="flex flex-wrap items-center gap-2 text-body font-semibold text-ink">
              <span className="min-w-0 [overflow-wrap:anywhere]" lang={item.contentLocale}>
                {item.title}
              </span>
              {item.contentLocale !== locale ? <span className="st info">{translate(locale, "portal.thaiBadge")}</span> : null}
            </h3>
            {item.excerpt ? (
              <p className="mt-1 line-clamp-3 text-body leading-[1.7] text-ink-2" lang={item.contentLocale}>
                {item.excerpt}
              </p>
            ) : null}
            <Link
              href={articlePath(locale, item.slug)}
              className={`mt-1 inline-flex min-h-11 items-center gap-1.5 text-body lg:min-h-8 ${LINK}`}
            >
              {translate(locale, "portal.readGuide")}
              <span className="sr-only" lang={item.contentLocale}>
                : {item.title}
              </span>
              <ArrowRight aria-hidden className="size-4" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
