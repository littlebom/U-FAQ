import { Search } from "lucide-react";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { BTN_PRIMARY } from "./ui";

/**
 * The Portal search form (spec §9): a plain GET form to /[locale]/search, so it works without JavaScript.
 * `hero` is the large field of the home page, with the icon and the button inside one rounded box.
 */
export function SearchBox({
  locale,
  defaultValue = "",
  className = "",
  hero = false,
}: {
  locale: Locale;
  defaultValue?: string;
  className?: string;
  hero?: boolean;
}) {
  const id = "portal-search-q";
  const field = {
    id,
    name: "q",
    type: "search",
    required: true,
    minLength: 2,
    maxLength: 200,
    defaultValue,
    placeholder: translate(locale, "search.placeholder"),
  } as const;
  const label = (
    <label htmlFor={id} className="sr-only">
      {translate(locale, "search.label")}
    </label>
  );

  if (hero) {
    return (
      <form
        role="search"
        method="get"
        action={`/${locale}/search`}
        className={`flex w-full max-w-[680px] items-center gap-2 rounded-[16px] border-2 border-line bg-surface p-1.5 pl-4 shadow-[var(--shadow-float)] focus-within:border-brand focus-within:ring-4 focus-within:ring-[color-mix(in_srgb,var(--brand)_18%,transparent)] ${className}`}
      >
        {label}
        <Search aria-hidden className="size-5 shrink-0 text-ink-2" />
        <input {...field} className="h-11 min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-ink-muted" />
        <button type="submit" className={`${BTN_PRIMARY} h-11 shrink-0 px-5`}>
          {translate(locale, "search.submit")}
        </button>
      </form>
    );
  }

  return (
    <form role="search" method="get" action={`/${locale}/search`} className={`flex w-full max-w-[560px] gap-2 ${className}`}>
      {label}
      <input {...field} className="input min-w-0 flex-1" />
      <button type="submit" className={BTN_PRIMARY}>
        <Search aria-hidden className="size-4" />
        {translate(locale, "search.submit")}
      </button>
    </form>
  );
}
