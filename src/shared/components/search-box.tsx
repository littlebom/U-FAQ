import { Search } from "lucide-react";
import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { BTN_PRIMARY } from "./ui";

/** The Portal search form (spec §9): a plain GET form to /[locale]/search, so it works without JavaScript. */
export function SearchBox({ locale, defaultValue = "", className = "" }: { locale: Locale; defaultValue?: string; className?: string }) {
  const id = "portal-search-q";
  return (
    <form role="search" method="get" action={`/${locale}/search`} className={`flex w-full max-w-[560px] gap-2 ${className}`}>
      <label htmlFor={id} className="sr-only">
        {translate(locale, "search.label")}
      </label>
      <input
        id={id}
        name="q"
        type="search"
        required
        minLength={2}
        maxLength={200}
        defaultValue={defaultValue}
        placeholder={translate(locale, "search.placeholder")}
        className="input min-w-0 flex-1"
      />
      <button type="submit" className={BTN_PRIMARY}>
        <Search aria-hidden className="size-4" />
        {translate(locale, "search.submit")}
      </button>
    </form>
  );
}
