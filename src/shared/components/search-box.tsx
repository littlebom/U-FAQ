import { Search } from "lucide-react";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { BTN_PRIMARY } from "./ui";

/** The Portal search form (spec §9): a plain GET form to /[locale]/search, so it works without JavaScript. */
export function SearchBox({ locale, defaultValue = "", className = "" }: { locale: Locale; defaultValue?: string; className?: string }) {
  const id = "portal-search-q";
  return (
    <form
      role="search"
      method="get"
      action={`/${locale}/search`}
      className={`flex w-full max-w-[640px] items-center gap-2 rounded-[16px] border border-field-line bg-surface p-1 pl-4 focus-within:border-brand focus-within:ring-4 focus-within:ring-[color-mix(in_srgb,var(--brand)_18%,transparent)] lg:p-[5px] lg:pl-4 ${className}`}
    >
      <label htmlFor={id} className="sr-only">
        {translate(locale, "search.label")}
      </label>
      <Search aria-hidden className="size-[18px] shrink-0 text-ink" />
      <input
        id={id}
        name="q"
        type="search"
        required
        minLength={2}
        maxLength={200}
        defaultValue={defaultValue}
        placeholder={translate(locale, "search.placeholder")}
        className="h-10 min-w-0 flex-1 bg-transparent text-field text-ink outline-none placeholder:text-ink-muted"
      />
      <button type="submit" className={`${BTN_PRIMARY} shrink-0 max-lg:h-11`}>
        {translate(locale, "search.submit")}
      </button>
    </form>
  );
}
