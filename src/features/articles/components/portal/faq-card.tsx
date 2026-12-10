import Link from "next/link";
import { ArrowRight, ChevronDown } from "lucide-react";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { FOCUS_RING, LINK, PORTAL_CARD } from "@/shared/components/ui";
import { articlePath } from "../../_internal/paths";
import type { PublicArticleLink } from "../../_internal/types";

/**
 * The questions as an accordion: the short answer (the excerpt) opens in place, with a link to the full article. Plain
 * <details> elements sharing a `name`, so one is open at a time and it works without JavaScript. The first starts open.
 */
export function FaqCard({ locale, items }: { locale: Locale; items: PublicArticleLink[] }) {
  return (
    <section aria-labelledby="faq-title" className={`${PORTAL_CARD} px-4 pb-3 pt-5 sm:px-6 sm:pt-6`}>
      <div className="flex items-baseline justify-between gap-3 border-b border-line pb-3">
        <h2 id="faq-title" className="text-section font-bold text-ink">
          {translate(locale, "portal.type.FAQ")}
        </h2>
        <p className="shrink-0 text-note text-ink-muted">
          {translate(locale, items.length === 1 ? "portal.questionsOne" : "portal.questions", { count: items.length })}
        </p>
      </div>
      <ul>
        {items.map((item, index) => (
          <li key={item.id} className="border-b border-line last:border-b-0 has-[details[open]]:border-transparent">
            <details
              name="faq"
              open={index === 0}
              className="group -mx-2 rounded-[12px] px-2 open:my-2 open:bg-[color-mix(in_srgb,var(--brand)_9%,transparent)] sm:-mx-3 sm:px-3"
              data-testid="faq-item"
            >
              <summary
                className={`flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-4 rounded-[10px] py-3 [&::-webkit-details-marker]:hidden ${FOCUS_RING}`}
              >
                <h3 className="flex min-w-0 flex-wrap items-center gap-2 text-card font-semibold leading-[1.6] text-ink group-open:text-brand-ink group-hover:text-brand-ink lg:text-body">
                  <span className="min-w-0 [overflow-wrap:anywhere]" lang={item.contentLocale}>
                    {item.title}
                  </span>
                  {item.contentLocale !== locale ? <span className="st info">{translate(locale, "portal.thaiBadge")}</span> : null}
                </h3>
                <ChevronDown
                  aria-hidden
                  className="size-4 shrink-0 text-ink transition-transform group-open:rotate-180 motion-reduce:transition-none"
                />
              </summary>
              <div className="pb-3 lg:pb-4">
                {item.excerpt ? (
                  <p className="text-body leading-[1.7] text-ink-2 [overflow-wrap:anywhere]" lang={item.contentLocale}>
                    {item.excerpt}
                  </p>
                ) : null}
                <Link
                  href={articlePath(locale, item.slug)}
                  className={`mt-1 inline-flex min-h-11 items-center gap-1.5 text-body lg:min-h-8 ${LINK}`}
                >
                  {translate(locale, "portal.readFull")}
                  <span className="sr-only" lang={item.contentLocale}>
                    : {item.title}
                  </span>
                  <ArrowRight aria-hidden className="size-4" />
                </Link>
              </div>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}
