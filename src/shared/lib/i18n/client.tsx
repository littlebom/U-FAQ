"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { DEFAULT_LOCALE, type Locale } from "./config";
import { makeT, type TFunction } from "./translate";

const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

/**
 * Provides the active locale to client components. The portal's `[locale]` layout (a Server Component) reads the
 * locale from the URL segment and passes it down once; navigating to another locale's URL renders a new tree.
 */
export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext);
}

/** Bound translator for client components: `const t = useT(); t("site.name")`. */
export function useT(): TFunction {
  const locale = useLocale();
  return useMemo(() => makeT(locale), [locale]);
}
