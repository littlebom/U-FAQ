import Link from "next/link";
import { CircleUserRound } from "lucide-react";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { BrandMark } from "./brand-mark";
import { LanguageSwitcher } from "./language-switcher";
import { ThemeToggle } from "./theme-toggle";
import { FOCUS_RING } from "./ui";

const TILE = `grid size-11 shrink-0 place-items-center rounded-[10px] text-ink-2 hover:bg-soft hover:text-ink lg:size-10 ${FOCUS_RING}`;
const LANGUAGE = `flex h-11 min-w-11 shrink-0 items-center justify-center rounded-[10px] px-3 lg:h-10 text-note font-semibold text-ink-2 hover:bg-soft hover:text-ink ${FOCUS_RING}`;

/**
 * The header of every Portal content page, a floating card like the admin's top bar: the brand (a link home), the
 * theme switch, the language switch and the account link. On a phone the account link keeps only its icon.
 */
export function PortalHeader({ locale }: { locale: Locale }) {
  return (
    <header className="sticky top-3 z-40 mx-auto mt-3 flex h-16 w-[calc(100%-32px)] max-w-[1296px] items-center justify-between gap-2 rounded-[14px] border border-line bg-[color-mix(in_srgb,var(--isl-surface)_90%,transparent)] px-3 shadow-[var(--shadow-float)] backdrop-blur-md lg:top-4 lg:mt-4 lg:h-[72px] lg:w-[calc(100%-96px)] lg:rounded-[16px] lg:px-5">
      <Link href={`/${locale}`} className={`min-w-0 rounded-[11px] ${FOCUS_RING}`}>
        <BrandMark />
      </Link>
      <div className="flex shrink-0 items-center lg:gap-2">
        <ThemeToggle className={TILE} />
        <LanguageSwitcher className={LANGUAGE} />
        <span aria-hidden className="mx-1 hidden h-6 w-px bg-line sm:block" />
        <Link
          href={`/${locale}/account`}
          className={`flex h-11 min-w-11 items-center justify-center gap-2 rounded-[10px] px-2.5 lg:h-10 text-body font-semibold text-ink-2 hover:bg-soft hover:text-ink sm:px-3 ${FOCUS_RING}`}
        >
          <CircleUserRound aria-hidden className="size-[18px]" />
          <span className="sr-only sm:not-sr-only">{translate(locale, "portal.account")}</span>
        </Link>
      </div>
    </header>
  );
}
