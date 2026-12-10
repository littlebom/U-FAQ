import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { LINK } from "./ui";

/** "Home > …" above a page title. An item without `href` is the page itself. */
export function Breadcrumb({
  locale,
  items,
  className = "",
}: {
  locale: Locale;
  items: Array<{ label: string; href?: string }>;
  className?: string;
}) {
  return (
    <nav aria-label={translate(locale, "portal.breadcrumb")} className={`text-body text-ink-2 ${className}`}>
      <ol className="flex flex-wrap items-center gap-x-2">
        <li>
          <Link href={`/${locale}`} className={LINK}>
            {translate(locale, "portal.home")}
          </Link>
        </li>
        {items.map((item) => (
          <li key={item.label} className="flex min-w-0 items-center gap-2" aria-current={item.href ? undefined : "page"}>
            <ChevronRight aria-hidden className="size-4 shrink-0" />
            {item.href ? (
              <Link href={item.href} className={LINK}>
                {item.label}
              </Link>
            ) : (
              item.label
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
