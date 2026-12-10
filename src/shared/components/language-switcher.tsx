"use client";

import { usePathname } from "next/navigation";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { localeCookie, switchLocalePath, switchLocaleSearch } from "@/shared/lib/i18n/switch-locale";

/** Switches to the same page in the other language and remembers the choice in NEXT_LOCALE. */
export function LanguageSwitcher({ className }: { className?: string }) {
  const locale = useLocale();
  const pathname = usePathname();
  const t = useT();
  const target = locale === "th" ? "en" : "th";

  const go = () => {
    document.cookie = localeCookie(target, window.location.protocol === "https:");
    window.location.assign(switchLocalePath(pathname, target) + switchLocaleSearch(window.location.search, target));
  };

  return (
    <button
      type="button"
      onClick={go}
      lang={target}
      className={
        className ??
        "flex h-9 items-center rounded-[10px] bg-soft px-3 text-[13px] font-semibold text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-brand"
      }
    >
      {t(`lang.${target}`)}
    </button>
  );
}
