import Link from "next/link";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { BrandMark } from "./brand-mark";
import { LanguageSwitcher } from "./language-switcher";
import { FOCUS_RING } from "./ui";

/** The header of every Portal content page: the brand (a link home), the account link and the language switch. */
export function PortalHeader({ locale }: { locale: Locale }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-6 py-3">
      <Link href={`/${locale}`} className={`rounded-[11px] ${FOCUS_RING}`}>
        <BrandMark />
      </Link>
      <div className="flex items-center gap-2">
        <Link
          href={`/${locale}/account`}
          className={`flex h-9 items-center rounded-[10px] px-3 text-[13px] font-semibold text-ink-2 hover:text-ink ${FOCUS_RING}`}
        >
          {translate(locale, "portal.account")}
        </Link>
        <LanguageSwitcher />
      </div>
    </header>
  );
}
